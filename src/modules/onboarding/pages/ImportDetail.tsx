import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Alert, Button, Card, Radio, Select, Spin, Table, Tabs } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import ActionModal from "../components/ActionModal";
import BackButton from "../components/BackButton";
import StatusTag from "../components/StatusTag";
import { useFillHeight } from "../fillHeight";
import { errorBody, errorText, formatBytes, formatDateTime, formatPlain, isStale } from "../format";
import type { StatusLabel } from "../labels";
import { optionLabel, useMeta, valueLabel } from "../meta";
import { dispositionFilename, getRaw, saveBlob } from "../raw";
import type { Import, ImportDiff, ImportRow, Page } from "../types";
import ToggleSwitch from "../components/ToggleSwitch";

/** The largest `limit` of a list (PRD API §3); every row of a sheet is loaded so the table can sort them all. */
const FETCH_LIMIT = 100;
/** Rows per page of the table; the pages are made here, over every loaded row. */
const PAGE_SIZES = [20, 50, 100];
/** Email-set diffs always follow the file (§19.2 step 6); not decidable (§19.3). */
const NOT_DECIDABLE = ["apd_emails", "terminal_manager_emails", "operator_type"];
const CANCELLABLE: Import["status"][] = ["uploaded", "preview_ready", "applying"];

/** What happens to a row (§19.2), in the order shown. */
const ROW_ACTIONS: StatusLabel[] = [
  { value: "add", label: "New airport", color: "green" },
  { value: "update", label: "Updated", color: "blue" },
  { value: "conflict", label: "Needs a decision", color: "orange" },
  { value: "unchanged", label: "No change", color: "default" },
  { value: "skip", label: "Skipped", color: "red" },
];

/** The compared fields of §19.2 step 6 and the operator type of step 5. */
const FIELDS: Record<string, string> = {
  name: "Airport name",
  operator_name: "Operator",
  operator_type: "Operator type",
  state: "State",
  city: "City",
  iata_code: "IATA code",
  apd_emails: "Airport Director emails",
  terminal_manager_emails: "Terminal Manager emails",
};

/** A change log row (§19.2 step 7) is only added or skipped. */
const CHANGE_ACTIONS: StatusLabel[] = [
  { value: "add", label: "Will be recorded", color: "green" },
  { value: "skip", label: "Not recorded", color: "red" },
];

/** For sorting text cells: empty last, case ignored. */
const compareText = (a: string | null, b: string | null): number =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b, undefined, { sensitivity: "base" });

/** A raw cell as text, or null when empty. */
const cell = (row: ImportRow, header: string): string | null => {
  const value = row.rawValues[header];
  return value === null || value === undefined || String(value).trim() === "" ? null : String(value).trim();
};

const DECISIONS: Record<string, string> = { use_excel: "Excel value used", keep_current: "Current value kept" };

type Sheet = "airports" | "changes";
type Pending = "apply" | "cancel";

const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** One count of the summary; a click shows only those rows. */
const CountTile = ({
  label,
  value,
  tone,
  active,
  onClick,
}: {
  label: string;
  value: number;
  tone: string;
  active: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`cursor-pointer rounded-xl border bg-white p-4 text-left shadow-sm transition hover:border-brand-300 ${
      active ? "border-brand-500 ring-1 ring-brand-500" : "border-slate-200"
    }`}
  >
    <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
    <div className={`mt-1 text-2xl font-semibold ${value > 0 ? tone : "text-slate-400"}`}>{value}</div>
  </button>
);

/**
 * PRD API §19: one import — its status and counts, the rows by sheet and action with their differences, the per-field
 * decisions of rows that need one and the operator type choice (§19.3), decide-all, rebuild (§19.4), apply (§19.5) and
 * cancel (§19.6), and the uploaded file as a download. The count tiles filter the rows.
 */
/** Who uploaded the file, when, its size, and when it was applied or cancelled: a small box of the file's details. */
const FileDetails = ({ item }: { item: Import }) => (
  <div className="flex flex-wrap items-center justify-end gap-x-1.5 rounded-lg border border-slate-200 bg-white/80 px-2.5 py-1 text-right text-xs text-slate-500 shadow-sm">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-3.5 w-3.5 shrink-0 text-brand-600" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 7.5v.01" />
    </svg>
    <span>
      Uploaded {formatDateTime(item.uploadedAt)}
      {item.uploadedBy?.name ? ` by ${item.uploadedBy.name}` : ""} · {formatBytes(item.file.sizeBytes)}
    </span>
    {item.appliedAt && (
      <span>
        · applied {formatDateTime(item.appliedAt)}
        {item.appliedBy?.name ? ` by ${item.appliedBy.name}` : ""}
      </span>
    )}
    {item.cancelledAt && (
      <span>
        · cancelled {formatDateTime(item.cancelledAt)}
        {item.cancelledBy?.name ? ` by ${item.cancelledBy.name}` : ""}
      </span>
    )}
  </div>
);

const ImportDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { meta, metaError } = useMeta();
  const [item, setItem] = useState<Import | null>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [sheet, setSheet] = useState<Sheet>("airports");
  const [actions, setActions] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  // The preview's rows scroll under a fixed header, the card ending at the bottom of the window (12px: the card's padding).
  const { ref: previewBox, height: previewHeight } = useFillHeight(12);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [startMailing, setStartMailing] = useState(false);
  const [dataChanged, setDataChanged] = useState(false);
  const [applied, setApplied] = useState(false);

  /** The latest load; an earlier one that ends after it changes nothing (decisions and filters reload quickly). */
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    if (!id) return;
    const seq = ++loadSeq.current;
    setLoading(true);
    setError(null);
    try {
      // Every row of the sheet (a master list has a few hundred), page by page, so sorting covers all of them.
      const fetchRows = async (): Promise<ImportRow[]> => {
        const all: ImportRow[] = [];
        for (let next = 1; ; next += 1) {
          const params: Record<string, string | number> = { sheet, page: next, limit: FETCH_LIMIT };
          if (actions.length) params.action = actions.join(",");
          const { data } = await pyservices.get<Page<ImportRow>>(`/onboarding/imports/${id}/rows`, { params });
          all.push(...data.items);
          if (next >= data.totalPages) return all;
        }
      };
      const [importResponse, allRows] = await Promise.all([
        pyservices.get<Import>(`/onboarding/imports/${id}`),
        fetchRows(),
      ]);
      if (seq !== loadSeq.current) return;
      setItem(importResponse.data);
      setRows(allRows);
    } catch (err) {
      if (seq === loadSeq.current) setError(errorText(err));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [id, sheet, actions]);

  useEffect(() => {
    load();
  }, [load]);

  const base = `/onboarding/imports/${id}`;
  const previewReady = item?.status === "preview_ready";

  /** Runs a POST action without a reason, then reloads the import and its rows. */
  const run = async (path: string, body: object, success: string) => {
    setBusy(true);
    setActionError(null);
    try {
      // decide-all and preview answer 200 Import; a rebuild that cannot parse the file ends `failed` (§19.4, §19.1).
      const { data } = await pyservices.post<Import>(`${base}/${path}`, body);
      if (data.status === "failed") {
        toast.error(`The preview could not be made again: ${data.error ?? "the file could not be read."}`);
      } else {
        toast.success(success);
        if (path === "preview") setDataChanged(false);
      }
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
    await load();
  };

  /**
   * PATCH /imports/{id}/rows/{rowId} (§19.3, no lockVersion): the row is replaced with the returned one, then the import
   * and its rows are reloaded, as a decision bumps the import's lockVersion and the apply sends it (B60). A failed one
   * reloads too, as run() does: the rows were rebuilt (new row ids) or the import was applied or cancelled meanwhile.
   */
  const decide = async (row: ImportRow, body: object) => {
    setActionError(null);
    try {
      const { data } = await pyservices.patch<ImportRow>(`${base}/rows/${row.id}`, body);
      setRows((current) => (current ? current.map((other) => (other.id === data.id ? data : other)) : current));
    } catch (err) {
      setActionError(errorText(err));
    }
    await load();
  };

  const download = async () => {
    if (!item) return;
    setActionError(null);
    try {
      const response = await getRaw<Blob>(`${base}/file`, "blob");
      saveBlob(response.data, dispositionFilename(response.headers["content-disposition"], item.file.originalFilename));
    } catch (err) {
      setActionError(errorText(err));
    }
  };

  const apply = async (reason: string) => {
    if (!item) return;
    setActionError(null);
    try {
      // §19.5: an apply that throws still answers 200, with status "failed".
      const { data } = await pyservices.post<Import>(`${base}/apply`, {
        reason,
        startMailing,
        lockVersion: item.lockVersion,
      });
      if (data.status === "failed") {
        toast.error(`It could not be applied: ${data.error ?? "unknown error"}`);
      } else if (data.status === "applied") {
        setApplied(true);
        toast.success("Import applied.");
      }
    } catch (err) {
      if (isStale(err)) {
        // B60: someone decided a row since this page was loaded; shown on the page, the modal closes and it reloads
        setActionError("The decisions changed since this page was loaded. Check them and apply again.");
        return;
      }
      if (errorBody(err)?.code !== "data_changed") throw err; // shown in the modal
      setDataChanged(true); // shown on the page with the rebuild button; the modal closes
    } finally {
      await load();
    }
  };

  const cancel = async (reason: string) => {
    try {
      await pyservices.post(`${base}/cancel`, { reason });
      toast.success("Import cancelled.");
    } finally {
      await load();
    }
  };

  // Another sheet or filter starts on the first page; a reload after a decision keeps the page.
  const showOnly = (action: string) => {
    setSheet("airports");
    setActions((current) => (current.length === 1 && current[0] === action ? [] : [action]));
    setPage(1);
  };

  const toggleAction = (action: string) => {
    setActions((current) => (current.includes(action) ? current.filter((item) => item !== action) : [...current, action]));
    setPage(1);
  };

  const decisionText = (diff: ImportDiff) => {
    if (!diff.decision) return null;
    const text =
      diff.field === "operator_type" ? optionLabel(meta?.operatorTypes, diff.decision) : (DECISIONS[diff.decision] ?? valueLabel(diff.decision));
    return <span className="text-xs text-slate-500">{text}</span>;
  };

  const diffControl = (row: ImportRow, diff: ImportDiff) => {
    if (!previewReady) return decisionText(diff);
    if (diff.field === "operator_type") {
      return (
        <Select
          size="small"
          className="min-w-48"
          value={diff.decision ?? undefined}
          options={meta?.operatorTypes ?? []}
          onChange={(value: string) => decide(row, { operatorType: value })}
        />
      );
    }
    if (row.action === "conflict" && !NOT_DECIDABLE.includes(diff.field)) {
      return (
        <Radio.Group
          size="small"
          optionType="button"
          value={diff.decision}
          onChange={(event) => decide(row, { decisions: { [diff.field]: event.target.value } })}
          options={[
            { value: "use_excel", label: "Use Excel" },
            { value: "keep_current", label: "Keep current" },
          ]}
        />
      );
    }
    return decisionText(diff);
  };

  const renderDiffs = (row: ImportRow) =>
    row.diffs.length ? (
      <div className="grid gap-2">
        {row.diffs.map((diff) => (
          <div key={diff.field} className="grid gap-x-4 gap-y-1 text-xs md:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
            <span className="font-medium text-slate-700">{FIELDS[diff.field] ?? valueLabel(diff.field)}</span>
            <span className="min-w-0 break-words">
              <span className="text-slate-400">Excel </span>
              {formatPlain(diff.excelValue)}
            </span>
            <span className="min-w-0 break-words text-slate-500">
              <span className="text-slate-400">Now </span>
              {formatPlain(diff.currentValue)}
            </span>
            <span>{diffControl(row, diff)}</span>
          </div>
        ))}
      </div>
    ) : (
      <span className="text-slate-400">—</span>
    );

  const warningsOf = (row: ImportRow): string[] => {
    const warnings = row.rawValues._warnings;
    return Array.isArray(warnings) ? warnings.map((warning) => String(warning)) : [];
  };

  const counts = item?.counts;
  const failed = item?.status === "failed";
  const rowActions = sheet === "changes" ? CHANGE_ACTIONS : ROW_ACTIONS;

  /**
   * What a new airport is created with, in two lines: operator, place and IATA code; then its email addresses, or that
   * it cannot be emailed when neither email cell holds an address (§19.2 steps 2 to 4: "None" / "N/A" cells are empty).
   */
  const newAirport = (row: ImportRow) => {
    const iata = cell(row, "IATA Code");
    const first = [
      cell(row, "Name of Airport Operator"),
      [cell(row, "City in which the airport is located"), cell(row, "State in which airport is located")]
        .filter(Boolean)
        .join(", "),
      iata && /^[A-Za-z]{3}$/.test(iata) ? `IATA ${iata.toUpperCase()}` : null,
    ].filter(Boolean);
    const emails = [
      ["Airport Director", cell(row, "Email ID of APD")],
      ["Terminal Manager", cell(row, "Email ID of Terminal Manager")],
    ].filter((entry): entry is [string, string] => !!entry[1] && entry[1].includes("@"));
    return (
      <div className="max-w-xl text-xs">
        <div className="text-slate-700">{first.join(" · ") || "—"}</div>
        {emails.length ? (
          <div className="mt-0.5 break-words text-slate-500">
            {emails.map(([label, value]) => `${label}: ${value}`).join(" · ")}
          </div>
        ) : (
          <div className="mt-0.5 text-orange-600">No email address in the file, so it cannot be emailed</div>
        )}
        {row.diffs.length > 0 && <div className="mt-2">{renderDiffs(row)}</div>}
      </div>
    );
  };

  /** A change log row: what changed, from what to what, and why, as written in the file. */
  const changeLog = (row: ImportRow) => {
    const field = cell(row, "Field / Column Changed");
    const before = cell(row, "Previous Value");
    const after = cell(row, "New Value");
    const why = cell(row, "Description / Reason");
    return (
      <div className="max-w-xl text-xs">
        <div className="font-medium text-slate-700">
          {[cell(row, "Change Type"), field].filter(Boolean).join(": ") || "—"}
        </div>
        {(before || after) && (
          <div className="mt-0.5 break-words text-slate-600">
            <span className="text-slate-400">From </span>
            {before ?? "empty"}
            <span className="text-slate-400"> to </span>
            {after ?? "empty"}
          </div>
        )}
        {why && <div className="mt-0.5 break-words text-slate-500">“{why}”</div>}
      </div>
    );
  };

  const details = (row: ImportRow) => {
    if (sheet === "changes") return changeLog(row);
    if (row.action === "add") return newAirport(row);
    if (row.action === "update" || row.action === "conflict") return renderDiffs(row);
    return null;
  };

  return (
    <div className="p-4 md:p-6">
      {!item && <BackButton to="/onboarding/import" label="all imports" />}
      {error && <Alert type="error" showIcon message={error} className="!mb-4" />}
      {metaError && <Alert type="warning" showIcon message={metaError} className="!mb-4" />}
      {actionError && (
        <Alert type="error" showIcon message={actionError} className="!mb-4" closable onClose={() => setActionError(null)} />
      )}
      <Spin spinning={loading && !item}>
        {item && counts && (
          <div className="grid min-w-0 gap-4 [&>*]:min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h1 className="min-w-0 break-all text-xl font-semibold text-slate-800">{item.file.originalFilename}</h1>
              <div className="flex flex-col items-end gap-2">
                <div className="flex flex-wrap justify-end gap-2">
                  <Button onClick={download}>Download the file</Button>
                  {CANCELLABLE.includes(item.status) && (
                    <Button danger disabled={busy} onClick={() => setPending("cancel")}>
                      Cancel import
                    </Button>
                  )}
                  {previewReady && (
                    <Button
                      type="primary"
                      disabled={busy}
                      onClick={() => {
                        setStartMailing(false);
                        setPending("apply");
                      }}
                    >
                      Apply
                    </Button>
                  )}
                  <BackButton to="/onboarding/import" label="all imports" inline />
                </div>
                {failed && <FileDetails item={item} />}
              </div>
            </div>

            {item.error && (
              <Alert type="error" showIcon message="The file could not be read." description={item.error} />
            )}
            {item.warnings.map((warning) => (
              <Alert
                key={warning.importId}
                type="warning"
                showIcon
                message={`This same file was already imported on ${formatDateTime(warning.appliedAt)}.`}
                action={
                  <Button size="small" onClick={() => navigate(`/onboarding/import/${warning.importId}`)}>
                    Open that import
                  </Button>
                }
              />
            ))}
            {dataChanged && (
              <Alert
                type="warning"
                showIcon
                message="Airports were changed after this preview was made."
                description="Make the preview again, check it, then apply."
                action={
                  <Button size="small" disabled={busy || !previewReady} onClick={() => run("preview", {}, "Preview made again.")}>
                    Make the preview again
                  </Button>
                }
              />
            )}
            {applied && item.status === "applied" && (
              <Alert
                type="success"
                showIcon
                message={`Applied: ${counts.added} new, ${counts.updated + counts.conflicts} updated, ${counts.unchanged} without change, ${counts.skipped} skipped.`}
                action={
                  <Button size="small" onClick={() => navigate("/onboarding/airports")}>
                    Open the airports
                  </Button>
                }
              />
            )}

            {!failed && (
              <>
                <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
                  <CountTile label="New airports" value={counts.added} tone="text-green-700" active={actions.length === 1 && actions[0] === "add"} onClick={() => showOnly("add")} />
                  <CountTile label="Updated" value={counts.updated} tone="text-brand-700" active={actions.length === 1 && actions[0] === "update"} onClick={() => showOnly("update")} />
                  <CountTile label="Need a decision" value={counts.conflicts} tone="text-orange-600" active={actions.length === 1 && actions[0] === "conflict"} onClick={() => showOnly("conflict")} />
                  <CountTile label="No change" value={counts.unchanged} tone="text-slate-700" active={actions.length === 1 && actions[0] === "unchanged"} onClick={() => showOnly("unchanged")} />
                  <CountTile label="Skipped" value={counts.skipped} tone="text-red-600" active={actions.length === 1 && actions[0] === "skip"} onClick={() => showOnly("skip")} />
                </div>
                <div className="-mt-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-500">
                    {counts.total} rows in the airports sheet. Airports missing from the file are left as they are.
                    {item.changesSheetRows > 0 &&
                      ` The change log sheet has ${item.changesSheetRows} row${item.changesSheetRows === 1 ? "" : "s"}${
                        item.changesSheetImported ? ", recorded in the airports' history" : ""
                      }.`}
                  </div>
                  <FileDetails item={item} />
                </div>
              </>
            )}

            {previewReady && counts.conflicts > 0 && (
              <Alert
                type="warning"
                showIcon
                message={`${counts.conflicts} airport${counts.conflicts === 1 ? " was" : "s were"} also edited by hand here, so the file and the current data differ.`}
                description="For each such field, choose the Excel value or keep the current one. Untouched, the current value is kept."
                action={
                  <div className="flex flex-col gap-2">
                    <Button size="small" disabled={busy} onClick={() => run("decide-all", { decision: "use_excel" }, "Every such field uses the Excel value.")}>
                      Use Excel for all
                    </Button>
                    <Button size="small" disabled={busy} onClick={() => run("decide-all", { decision: "keep_current" }, "Every such field keeps the current value.")}>
                      Keep current for all
                    </Button>
                  </div>
                }
              />
            )}

            {!failed && (
              <Card size="small" className="shadow-sm">
                <Tabs
                  activeKey={sheet}
                  onChange={(key) => {
                    const next = key as Sheet;
                    setSheet(next);
                    const allowed = (next === "changes" ? CHANGE_ACTIONS : ROW_ACTIONS).map((action) => action.value);
                    setActions((current) => current.filter((action) => allowed.includes(action)));
                    setPage(1);
                  }}
                  items={[
                    { key: "airports", label: `Airports sheet (${counts.total})` },
                    { key: "changes", label: `Change log sheet (${item.changesSheetRows})` },
                  ]}
                  tabBarExtraContent={
                    previewReady ? (
                      <Button size="small" disabled={busy} onClick={() => run("preview", {}, "Preview made again.")}>
                        Make the preview again
                      </Button>
                    ) : undefined
                  }
                />
                {sheet === "changes" && (
                  <div className="mb-3 text-xs text-slate-500">
                    On apply, each row here is written into that airport's History as a past change, noted "From Excel
                    change log (original date unknown)". These rows do not change the airport's data; the Airports sheet
                    does that.
                  </div>
                )}
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-sm text-slate-500">Show only</span>
                  {rowActions.map((action) => {
                    const on = actions.includes(action.value);
                    return (
                      <Button
                        key={action.value}
                        size="small"
                        shape="round"
                        type={on ? "primary" : "default"}
                        ghost={on}
                        onClick={() => toggleAction(action.value)}
                      >
                        {action.label}
                      </Button>
                    );
                  })}
                  {actions.length > 0 && (
                    <Button
                      size="small"
                      type="link"
                      onClick={() => {
                        setActions([]);
                        setPage(1);
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </div>
                <div ref={previewBox}>
                  <Table<ImportRow>
                    size="small"
                    rowKey="id"
                    loading={loading}
                    dataSource={rows ?? []}
                    scroll={{ x: "max-content", y: previewHeight }}
                    locale={{ emptyText: actions.length ? "No rows like this." : "No rows." }}
                    // Pages made here over every loaded row (a sheet has a few hundred), so sorting covers all of them;
                    // a sort goes back to the first page (antd calls onChange with page 1).
                    pagination={{
                      current: page,
                      pageSize,
                      pageSizeOptions: PAGE_SIZES,
                      showSizeChanger: true,
                      showTotal: (total, [first, last]) => `${first}–${last} of ${total} rows`,
                      onChange: (next, size) => {
                        setPage(size === pageSize ? next : 1);
                        setPageSize(size);
                      },
                    }}
                    sticky={previewHeight === undefined}
                    // A click only flips the order; antd's third "unsorted" click fell back to file order, which looked random.
                    sortDirections={["ascend", "descend", "ascend"]}
                    columns={[
                      {
                        title: "Row",
                        dataIndex: "excelRow",
                        width: 80,
                        defaultSortOrder: "ascend",
                        sorter: (a, b) => a.excelRow - b.excelRow,
                        showSorterTooltip: { title: "Sort by the row in the Excel file" },
                        render: (value: number) => <span className="text-slate-500">{value}</span>,
                      },
                      {
                        title: "Airport",
                        key: "airport",
                        sorter: (a, b) => compareText(a.icaoCode, b.icaoCode),
                        showSorterTooltip: { title: "Sort by ICAO code" },
                        render: (_, row) => (
                          <div className="max-w-56">
                            {row.airportId ? (
                              <Link to={`/onboarding/airports/${row.airportId}`} className="font-semibold">
                                {row.icaoCode ?? "—"}
                              </Link>
                            ) : (
                              <span className="font-semibold">{row.icaoCode ?? "—"}</span>
                            )}
                            <div className="truncate text-slate-700">{formatPlain(row.rawValues["Airport Name"])}</div>
                          </div>
                        ),
                      },
                      {
                        title: "What happens",
                        key: "action",
                        sorter: (a, b) => {
                          const order = rowActions.map((action) => action.value);
                          return order.indexOf(a.action) - order.indexOf(b.action) || compareText(a.skipReason, b.skipReason);
                        },
                        showSorterTooltip: { title: "Sort by what happens" },
                        render: (_, row) => (
                          <div className="max-w-56">
                            <StatusTag list={rowActions} value={row.action} />
                            {row.skipReason && <div className="mt-1 text-xs text-slate-500">{capitalise(row.skipReason)}</div>}
                            {warningsOf(row).map((warning) => (
                              <div key={warning} className="mt-1 text-xs text-amber-700">
                                {capitalise(warning)}
                              </div>
                            ))}
                          </div>
                        ),
                      },
                      {
                        title: sheet === "changes" ? "Change" : "Details",
                        key: "details",
                        // the change type and field, or the operator: what a reader groups by
                        sorter: (a, b) =>
                          sheet === "changes"
                            ? compareText(
                                [cell(a, "Change Type"), cell(a, "Field / Column Changed")].join(" "),
                                [cell(b, "Change Type"), cell(b, "Field / Column Changed")].join(" ")
                              )
                            : compareText(cell(a, "Name of Airport Operator"), cell(b, "Name of Airport Operator")),
                        showSorterTooltip: { title: sheet === "changes" ? "Sort by kind of change" : "Sort by operator" },
                        render: (_, row) => details(row),
                      },
                    ]}
                  />
                </div>
              </Card>
            )}

            {item.sheetFormatVersion && (
              <div className="text-xs text-slate-400">Sheet format {item.sheetFormatVersion}</div>
            )}
          </div>
        )}
      </Spin>

      {pending === "apply" && item && (
        <ActionModal title="Apply the import" okText="Apply" onSubmit={apply} onClose={() => setPending(null)}>
          <p className="mb-3 text-sm">
            {counts?.added ?? 0} new airport{counts?.added === 1 ? "" : "s"} added and{" "}
            {(counts?.updated ?? 0) + (counts?.conflicts ?? 0)} updated, the fields that needed a decision as decided.
            Airports missing from the file are left as they are.
          </p>
          {(counts?.added ?? 0) > 0 && (
            <>
              <label className="flex items-center gap-2 text-sm">
                <ToggleSwitch checked={startMailing} onChange={setStartMailing} />
                Start sending requests to the new airports
              </label>
              <p className="mb-3 mt-1 text-xs text-slate-500">
                While "Send emails" is off in Settings, nothing is sent; the new airports wait until it is turned on.
              </p>
            </>
          )}
        </ActionModal>
      )}
      {pending === "cancel" && item && (
        <ActionModal title="Cancel the import" okText="Cancel import" danger onSubmit={cancel} onClose={() => setPending(null)}>
          <p className="mb-3 text-sm">Nothing from this file is saved. The airports stay as they are.</p>
        </ActionModal>
      )}
    </div>
  );
};

export default ImportDetail;
