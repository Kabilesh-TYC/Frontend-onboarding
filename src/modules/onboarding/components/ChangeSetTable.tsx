import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Spin, Table, Tag } from "antd";
import pyservices from "../../../pyservices/client";
import { errorText, formatDateTime, formatPlain } from "../format";
import { historyCodeLabel, historyFieldLabel, SOURCE_HEADLINES } from "../historyLabels";
import { optionLabel, useMeta, valueLabel } from "../meta";
import type { ChangeSetDetail, ChangeSetItem, FieldChange, Meta, Option, Page } from "../types";
import ToggleSwitch from "./ToggleSwitch";

/** B48: without an airport scope, a change set with more field changes than this is not loaded on expand. */
const LARGE_CHANGE_SET = 300;

/** B48 (MS15b): the `actions` the tables send while "Show creations and access" is off. */
export const CHANGE_ACTIONS = "changed,removed";

interface ChangeSetTableProps {
  result: Page<ChangeSetItem> | null;
  loading: boolean;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  /** GET /meta historySources (labels of `source`). */
  sources: Option[] | undefined;
  /** The "Show creations and access" switch; the parent sends `actions` while it is off. Left out: no switch. */
  showAll: boolean;
  onShowAllChange?: (showAll: boolean) => void;
  /** B48: the airport the details are scoped to (`?airportId=`), or null for whole change sets. */
  scopeAirportId: string | null;
  /** Leaves out the Airport column where no change set has one (settings and access). */
  hideAirport?: boolean;
}

/** One expanded change set: loading, its §15.3 detail, or the error of that call. */
type DetailState = { status: "loading" } | { status: "ready"; detail: ChangeSetDetail } | { status: "error"; message: string };

/** A record whose field changes are all `added`, shown as one line that expands to its fields. */
interface CreatedRecord {
  id: string;
  label: string;
  children: FieldChange[];
}

type DetailRow = FieldChange | CreatedRecord;

const isCreated = (row: DetailRow): row is CreatedRecord => "children" in row;

const ACTION_WORDS: Record<string, string> = {
  added: "added",
  changed: "changed",
  removed: "removed",
  viewed: "viewed",
  exported: "exported",
};

const ACTION_TAGS: Record<string, { label: string; color: string }> = {
  added: { label: "Added", color: "green" },
  changed: { label: "Changed", color: "blue" },
  removed: { label: "Removed", color: "red" },
  viewed: { label: "Viewed", color: "default" },
  exported: { label: "Exported", color: "default" },
};

/** "3 changed · 1 removed" from the action counts (zero counts left out). */
const countsText = (counts: ChangeSetItem["actionCounts"]): string =>
  Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([action, count]) => `${count} ${ACTION_WORDS[action] ?? action}`)
    .join(" · ");

/** §4.8: an admin's name, "System", or the computed name of an airport actor ("Airport reply"); role apart. */
const actorParts = (actor: ChangeSetItem["actor"]): { name: string; role: string | null } => {
  if (actor.type === "system") return { name: "System", role: null };
  if (actor.type === "admin") return { name: actor.name ?? actor.userId ?? "Admin", role: actor.role ? valueLabel(actor.role) : null };
  return { name: actor.name ?? valueLabel(actor.type), role: null };
};

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const CODE = /^[a-z]+(_[a-z]+)+$/;

/** A history value in words: Yes / No, times in IST, codes by the field's option list or as words, empty as "—". */
const valueText = (value: unknown, field: string | null, meta: Meta | null): string => {
  if (value === true) return "Yes";
  if (value === false) return "No";
  if (typeof value === "string" && ISO_TIME.test(value)) return formatDateTime(value);
  if (typeof value === "string") {
    const label = historyCodeLabel(field, value, meta);
    if (label) return label;
    if (CODE.test(value)) return valueLabel(value);
  }
  return formatPlain(value);
};

/** A summary line (§4.8 "<label>: <field> <old> → <new>", label itself "TEST: cycle 1") as record and field. */
const SUMMARY_LINE = /^((?:[^:]+: )+)([a-z_][a-z0-9_.]*)(?: |$)/;

/**
 * "Cycle 1 · Status, Cancel reason, Closed at": the records and fields in the summary lines (at most 4 fields shown),
 * so a row says what was touched without its values. Lines that do not parse are skipped.
 */
const touchedText = (row: ChangeSetItem, scoped: boolean, meta: Meta | null): string => {
  const records = new Map<string, string[]>();
  for (const line of row.summary) {
    const match = SUMMARY_LINE.exec(line);
    if (!match) continue;
    // The row's own airport is in the Airport column, so "TEST: cycle 1" reads "Cycle 1" there.
    const record = ownRecordLabel(match[1].slice(0, -2), row.timeline?.label ?? null, scoped);
    const fields = records.get(record) ?? [];
    const field = historyFieldLabel(match[2], meta);
    if (!fields.includes(field)) fields.push(field);
    records.set(record, fields);
  }
  const parts = [...records.entries()].map(([record, fields]) => {
    const shown = fields.slice(0, 4).join(", ");
    return `${record} · ${shown}${fields.length > 4 ? ", …" : ""}`;
  });
  return parts.join("; ");
};

/**
 * The field changes grouped by record (entityType + entityId), in recording order of each record's first row: a
 * record with only `added` rows becomes one CreatedRecord; the rows of any other record stay one by one.
 */
const detailRows = (items: FieldChange[]): DetailRow[] => {
  const records = new Map<string, FieldChange[]>();
  for (const item of items) {
    const key = `${item.entityType}:${item.entityId}`;
    const rows = records.get(key);
    if (rows) rows.push(item);
    else records.set(key, [item]);
  }
  return [...records.entries()].flatMap(([key, rows]): DetailRow[] =>
    rows.every((row) => row.action === "added")
      ? [{ id: `created:${key}`, label: rows[0].entityLabel ?? valueLabel(rows[0].entityType), children: rows }]
      : rows,
  );
};

/** For a CreatedRecord row: the first column spans the table, the others are hidden. */
const createdSpan = (span: number) => (row: DetailRow) => ({ colSpan: isCreated(row) ? span : 1 });

/** "TEST: answer set" → "Answer set" on an airport's own page (the airport is the page). */
const recordLabel = (label: string, scoped: boolean): string => {
  const text = scoped ? label.replace(/^[A-Z0-9]{3,4}: /, "") : label;
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** The record label without the airport prefix when it is the change set's own airport (shown in its row already). */
const ownRecordLabel = (label: string, airport: string | null, scoped: boolean): string =>
  recordLabel(airport && label.startsWith(`${airport}: `) ? label.slice(airport.length + 2) : label, scoped);

const FieldChanges = ({
  items,
  scoped,
  airport,
  meta,
}: {
  items: FieldChange[];
  scoped: boolean;
  airport: string | null;
  meta: Meta | null;
}) => (
  <Table<DetailRow>
    size="small"
    rowKey="id"
    pagination={false}
    dataSource={detailRows(items)}
    scroll={{ x: true }}
    expandable={{ childrenColumnName: "children" }}
    columns={[
      {
        title: "Record",
        key: "record",
        onCell: createdSpan(5),
        render: (_, row) =>
          isCreated(row)
            ? `${ownRecordLabel(row.label, airport, scoped)} created (${row.children.length} fields)`
            : ownRecordLabel(row.entityLabel ?? valueLabel(row.entityType), airport, scoped),
      },
      { title: "Field", key: "field", onCell: createdSpan(0), render: (_, row) => (isCreated(row) ? null : historyFieldLabel(row.field, meta)) },
      {
        title: "",
        key: "action",
        onCell: createdSpan(0),
        render: (_, row) => {
          if (isCreated(row)) return null;
          const tag = ACTION_TAGS[row.action] ?? { label: valueLabel(row.action), color: "default" };
          return <Tag color={tag.color}>{tag.label}</Tag>;
        },
      },
      {
        title: "Before",
        key: "before",
        onCell: createdSpan(0),
        render: (_, row) =>
          isCreated(row) ? null : (
            <span className="whitespace-pre-wrap break-words text-slate-500">
              {row.action === "added" ? "—" : valueText(row.oldValue, row.field, meta)}
            </span>
          ),
      },
      {
        title: "After",
        key: "after",
        onCell: createdSpan(0),
        render: (_, row) =>
          isCreated(row) ? null : (
            <span className="whitespace-pre-wrap break-words">
              {row.action === "removed" ? "—" : valueText(row.newValue, row.field, meta)}
              {row.isSensitive && <Tag className="ml-2">Hidden</Tag>}
            </span>
          ),
      },
    ]}
  />
);

/**
 * A page of change sets (PRD API §4.8) for GET /history and GET /airports/{id}/timeline (§15.1, §15.2), newest first,
 * with the "Show creations and access" switch above it (B48). One line per change set (what happened, who, when); a
 * click expands it and loads GET /change-sets/{id} (§15.3) once, airport-scoped with `scopeAirportId`, showing its
 * field changes grouped by record (sensitive values stay masked); without a scope a large change set is not loaded.
 * The Airport column is left out on an airport's own page. Read only (B47): no restore and no reveal.
 */
const ChangeSetTable = ({
  result,
  loading,
  page,
  pageSize,
  onPageChange,
  sources,
  showAll,
  onShowAllChange,
  scopeAirportId,
  hideAirport = false,
}: ChangeSetTableProps) => {
  const [details, setDetails] = useState<Record<string, DetailState>>({});
  const requested = useRef(new Set<string>());
  const scoped = scopeAirportId !== null;
  const { meta } = useMeta();

  const detailKey = (id: string) => `${id}:${scopeAirportId ?? ""}`;
  const isLarge = (row: ChangeSetItem) => !scopeAirportId && row.fieldChangeCount > LARGE_CHANGE_SET;

  // Change sets never change (append-only), so a loaded detail is kept per scope; a failed load is retried on the
  // next expand.
  const loadDetail = async (id: string) => {
    const key = detailKey(id);
    if (requested.current.has(key)) return;
    requested.current.add(key);
    setDetails((current) => ({ ...current, [key]: { status: "loading" } }));
    try {
      const params = scopeAirportId ? { airportId: scopeAirportId } : undefined;
      const { data } = await pyservices.get<ChangeSetDetail>(`/onboarding/change-sets/${id}`, { params });
      setDetails((current) => ({ ...current, [key]: { status: "ready", detail: data } }));
    } catch (err) {
      requested.current.delete(key);
      setDetails((current) => ({ ...current, [key]: { status: "error", message: errorText(err) } }));
    }
  };

  const expanded = (row: ChangeSetItem) => {
    if (isLarge(row)) {
      return (
        <div className="text-sm text-slate-500">
          Large change ({row.fieldChangeCount} fields); open it from the airport's page to see the details.
        </div>
      );
    }
    const state = details[detailKey(row.id)];
    if (!state || state.status === "loading") return <Spin size="small" />;
    if (state.status === "error") return <Alert type="error" showIcon message={state.message} />;
    return <FieldChanges items={state.detail.fieldChanges} scoped={scoped} airport={row.timeline?.label ?? null} meta={meta} />;
  };

  return (
    <>
      {onShowAllChange && (
        <label className="mb-3 flex items-center gap-2 text-sm text-slate-600">
          <ToggleSwitch size="small" checked={showAll} onChange={onShowAllChange} /> Also show records created and data
          viewed
        </label>
      )}
      <Table<ChangeSetItem>
        size="small"
        rowKey="id"
        loading={loading}
        dataSource={result?.items ?? []}
        scroll={{ x: true }}
        rowClassName="cursor-pointer"
        locale={{ emptyText: "No changes yet." }}
        pagination={{
          current: page,
          pageSize,
          total: result?.total ?? 0,
          showSizeChanger: false,
          hideOnSinglePage: true,
          onChange: onPageChange,
        }}
        expandable={{
          expandRowByClick: true,
          expandedRowRender: expanded,
          onExpand: (open, row) => {
            if (open && !isLarge(row)) loadDetail(row.id);
          },
        }}
        columns={[
          {
            title: "When",
            dataIndex: "occurredAt",
            className: "whitespace-nowrap",
            render: (value: string) => formatDateTime(value),
          },
          {
            title: "What happened",
            key: "what",
            render: (_, row) => (
              <div>
                <span className="font-medium text-slate-800">
                  {SOURCE_HEADLINES[row.source] ?? optionLabel(sources, row.source)}
                </span>
                <span className="ml-2 text-xs text-slate-500">{countsText(row.actionCounts)}</span>
                {touchedText(row, scoped, meta) && <div className="text-xs text-slate-500">{touchedText(row, scoped, meta)}</div>}
                {row.reason && <div className="text-xs text-slate-500">“{row.reason}”</div>}
              </div>
            ),
          },
          {
            title: "By",
            key: "actor",
            className: "whitespace-nowrap",
            render: (_, row) => {
              const { name, role } = actorParts(row.actor);
              return (
                <span>
                  {name}
                  {role && <span className="ml-1 text-xs text-slate-500">· {role}</span>}
                </span>
              );
            },
          },
          ...(scoped || hideAirport
            ? []
            : [
                {
                  title: "Airport",
                  key: "airport",
                  render: (_: unknown, row: ChangeSetItem) =>
                    !row.timeline ? (
                      "—"
                    ) : row.timeline.type === "airport" ? (
                      <Link to={`/onboarding/airports/${row.timeline.id}`} onClick={(event) => event.stopPropagation()}>
                        {row.timeline.label}
                      </Link>
                    ) : (
                      row.timeline.label
                    ),
                },
              ]),
        ]}
      />
    </>
  );
};

export default ChangeSetTable;
