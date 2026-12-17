import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert, AutoComplete, Button, ConfigProvider, Input, Select, Table, Tag, type ThemeConfig } from "antd";
import pyservices from "../../../pyservices/client";
import { AccessContext, useCan } from "../access";
import { useFillHeight } from "../fillHeight";
import { useAirportSearch } from "../airportSearch";
import AirportCreateModal from "../components/AirportCreateModal";
import PillNav from "../components/PillNav";
import { errorText, formatDateTime } from "../format";
import { ANSWER_STATUSES, MAILING_STATES, answerStatusLabel, mailingStateLabel, sendKindLabel } from "../labels";
import { useMeta } from "../meta";
import { LIFT, TABLE_HEAD, TABLE_THEME } from "../surface";
import type { AirportListItem, Page } from "../types";

const PAGE_SIZE = 50;

/** The sortable columns, Airport (name) and Last confirmed (§7.1 `sort`; NULLs last either way). */
const SORT_KEYS = ["name", "lastConfirmedAt"] as const;
type SortKey = (typeof SORT_KEYS)[number];

const VIEWS: { value: View; label: string }[] = [
  { value: "live", label: "Active" },
  { value: "deleted", label: "Deleted" },
];

/** The bar's fields have no labels, so their placeholders are slate-500 (4.8:1 on white) rather than antd's 25% black. */
const BAR_THEME: ThemeConfig = { token: { colorTextPlaceholder: "#64748b" } };

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4 text-slate-500" aria-hidden="true">
    <path d="m21 21-4.3-4.3M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z" />
  </svg>
);

type View = "live" | "deleted";

const ANSWER_VALUES = ANSWER_STATUSES.map((status) => status.value);
// "deleted" is the Deleted view, not a filter value.
const MAILING_OPTIONS = MAILING_STATES.filter((state) => state.value !== "deleted");
const MAILING_VALUES = MAILING_OPTIONS.map((state) => state.value);

/**
 * PRD API §7.1 — GET /airports; Export (§20.1, `data.export`) sends the same filters (B49). B50: "Add airport" (§7.4,
 * `airports.edit`) and, with `records.delete`, a "Deleted" view (`deleted=only`). The filters, view, sort (header clicks,
 * sorted by the API across all pages) and page are kept in the URL (`?q=&answerStatus=&mailingState=&view=deleted&sort=
 * &page=`, lists comma-separated), so Back from an airport returns to the same list and the dashboard can link to an
 * answer status. Export takes the filters but not the sort (§20.1).
 */
const AirportsList = () => {
  const can = useCan();
  const { isSuperadmin } = useContext(AccessContext);
  const navigate = useNavigate();
  const { meta, metaError } = useMeta();
  const [searchParams, setSearchParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [result, setResult] = useState<Page<AirportListItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const canSeeDeleted = can("records.delete");
  // The rows scroll inside the table card under a fixed header, so the card (and its pager) ends at the window's foot.
  const { ref: tableCard, height: tableHeight } = useFillHeight();

  // The filters, the view and the page live in the URL, so Back from an airport returns to the same list.
  const q = searchParams.get("q") ?? "";
  const [search, setSearch] = useState(q);
  const answerStatus = useMemo(
    () => (searchParams.get("answerStatus") ?? "").split(",").filter((value) => ANSWER_VALUES.includes(value)),
    [searchParams],
  );
  const mailingState = useMemo(
    () => (searchParams.get("mailingState") ?? "").split(",").filter((value) => MAILING_VALUES.includes(value)),
    [searchParams],
  );
  const view: View = canSeeDeleted && searchParams.get("view") === "deleted" ? "deleted" : "live";
  const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "", 10) || 1);
  // `?sort=name` or `?sort=-lastConfirmedAt`; none (or an unknown one) leaves the API's default, ICAO code.
  const sortParam = searchParams.get("sort") ?? "";
  const sortKey = SORT_KEYS.find((key) => key === sortParam.replace(/^-/, "")) ?? null;
  const sort = sortKey && `${sortParam.startsWith("-") ? "-" : ""}${sortKey}`;
  const sortOrderOf = (key: SortKey) => (sortKey === key ? (sort?.startsWith("-") ? "descend" : "ascend") : null);

  /** Sets (or, for an empty value, drops) URL params in place, without a history entry per change. */
  const updateParams = useCallback(
    (patch: Record<string, string | null>) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(patch)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const chooseAnswerStatus = (value: string[]) => updateParams({ answerStatus: value.join(",") || null, page: null });

  /** The §7.1 filters the list sends (and the export, §20.1). */
  const filters = useMemo(() => {
    const params: Record<string, string> = {};
    if (q.trim()) params.q = q.trim();
    if (answerStatus.length) params.answerStatus = answerStatus.join(",");
    if (mailingState.length) params.mailingState = mailingState.join(",");
    if (view === "deleted") params.deleted = "only";
    return params;
  }, [q, answerStatus, mailingState, view]);

  const filtered = Boolean(q.trim() || answerStatus.length || mailingState.length);

  const clearFilters = () => {
    setSearch("");
    updateParams({ q: null, answerStatus: null, mailingState: null, page: null });
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await pyservices.get<Page<AirportListItem>>("/onboarding/airports", {
        params: { ...filters, ...(sort ? { sort } : {}), page, limit: PAGE_SIZE },
      });
      setResult(data);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [filters, sort, page]);

  useEffect(() => {
    load();
  }, [load]);

  const total = result?.total;
  // A page past the end (an old link, or rows deleted since) would show an empty table with no pager: go to page 1.
  useEffect(() => {
    if (total !== undefined && page > 1 && page > Math.ceil(total / PAGE_SIZE)) updateParams({ page: null });
  }, [total, page, updateParams]);
  const airportSuggestions = useAirportSearch();
  const applySearch = useCallback(
    (value: string) => {
      // Only a changed search resets the page (on load the box already holds `q`).
      if (value.trim() !== q) updateParams({ q: value.trim() || null, page: null });
    },
    [q, updateParams],
  );
  // Searches as you type, once typing pauses (Enter searches at once).
  useEffect(() => {
    const timer = setTimeout(() => applySearch(search), 300);
    return () => clearTimeout(timer);
  }, [search, applySearch]);
  const chooseView = (next: View) => updateParams({ view: next === "deleted" ? next : null, page: null });
  // Typing filters the table (once it pauses) and lists the matching airports below; picking one opens it.
  const searchBox = (width: string) => (
    <AutoComplete
      className={width}
      value={search}
      options={search.trim() ? airportSuggestions.options : []}
      onSearch={(text) => {
        setSearch(text);
        airportSuggestions.search(text);
      }}
      onSelect={(airportId: string) => navigate(`/onboarding/airports/${airportId}`)}
    >
      <Input
        allowClear
        variant="borderless"
        prefix={<SearchIcon />}
        aria-label="Search airports"
        placeholder="Search ICAO, IATA, name or city"
        onPressEnter={() => applySearch(search)}
      />
    </AutoComplete>
  );
  const answerSelect = (width: string) => (
    <Select
      mode="multiple"
      allowClear
      variant="borderless"
      className={width}
      aria-label="Answer status"
      placeholder="Answer status"
      maxTagCount="responsive"
      value={answerStatus}
      onChange={chooseAnswerStatus}
      options={ANSWER_STATUSES.map(({ value, label }) => ({ value, label }))}
    />
  );
  const mailingSelect = (width: string) => (
    <Select
      mode="multiple"
      allowClear
      variant="borderless"
      className={width}
      aria-label="Mailing"
      placeholder="Mailing"
      maxTagCount="responsive"
      value={mailingState}
      onChange={(value: string[]) => updateParams({ mailingState: value.join(",") || null, page: null })}
      options={MAILING_OPTIONS.map(({ value, label }) => ({ value, label }))}
    />
  );
  const clearButton = filtered && (
    <Button type="link" size="small" onClick={clearFilters}>
      Clear
    </Button>
  );
  const table = (
    <ConfigProvider theme={TABLE_THEME}>
      <Table<AirportListItem>
        rowKey="id"
        loading={loading}
        dataSource={result?.items ?? []}
        scroll={{ x: "max-content", y: tableHeight }}
        rowClassName="cursor-pointer"
        showSorterTooltip={false}
        onChange={(_pagination, _filters, sorter, extra) => {
          if (extra.action !== "sort") return;
          const chosen = Array.isArray(sorter) ? sorter[0] : sorter;
          const key = chosen?.order ? (chosen.columnKey as SortKey) : null;
          // A third click on a header clears the sort (back to ICAO code order).
          updateParams({ sort: key && `${chosen.order === "descend" ? "-" : ""}${key}`, page: null });
        }}
        onRow={(row) => ({ onClick: () => navigate(`/onboarding/airports/${row.id}`) })}
        locale={{ emptyText: filtered ? "No airports match these filters." : "No airports yet." }}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: total ?? 0,
          showSizeChanger: false,
          hideOnSinglePage: true,
          onChange: (next) => updateParams({ page: next > 1 ? String(next) : null }),
          className: "!px-4",
        }}
        columns={[
          {
            title: "Airport",
            key: "name",
            sorter: true,
            sortOrder: sortOrderOf("name"),
            render: (_, row) => (
              <div>
                <div className="font-medium text-slate-800">{row.name}</div>
                <div className="mt-1 flex items-center gap-1.5">
                  <Link
                    to={`/onboarding/airports/${row.id}`}
                    className="rounded-md bg-brand-50 px-1.5 py-0.5 font-mono text-xs font-semibold !text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {row.icaoCode}
                  </Link>
                  {row.iataCode && <span className="font-mono text-xs text-slate-500">{row.iataCode}</span>}
                </div>
              </div>
            ),
          },
          {
            title: "Location",
            key: "location",
            render: (_, row) => (
              <div>
                <div>{row.city}</div>
                <div className="text-xs text-slate-500">{row.state}</div>
              </div>
            ),
          },
          {
            title: "Answers",
            dataIndex: "answerStatus",
            render: (value: string) => {
              const status = answerStatusLabel(value);
              return <Tag color={status.color}>{status.label}</Tag>;
            },
          },
          {
            title: "Mailing",
            key: "mailing",
            render: (_, row) => {
              const state = mailingStateLabel(row.mailing.state);
              return (
                <div>
                  <Tag color={state.color}>{state.label}</Tag>
                  {row.mailing.nextSendDueAt && (
                    <div className="mt-1 text-xs text-slate-500">
                      {sendKindLabel(row.mailing.nextSendKind)} on {formatDateTime(row.mailing.nextSendDueAt)}
                    </div>
                  )}
                  {row.mailing.pausedUntil && (
                    <div className="mt-1 text-xs text-slate-500">Until {formatDateTime(row.mailing.pausedUntil)}</div>
                  )}
                </div>
              );
            },
          },
          {
            title: "Last confirmed",
            dataIndex: "lastConfirmedAt",
            key: "lastConfirmedAt",
            sorter: true,
            sortOrder: sortOrderOf("lastConfirmedAt"),
            render: (value: string | null) =>
              value ? formatDateTime(value) : <span className="text-slate-400">Never</span>,
          },
          {
            title: "Recipients",
            key: "recipients",
            render: (_, row) => (
              <div className="whitespace-nowrap">
                {row.recipients.to} To · {row.recipients.cc} CC
                {row.recipients.bounced > 0 && (
                  <Tag color="red" className="!ml-2">
                    {row.recipients.bounced} bounced
                  </Tag>
                )}
              </div>
            ),
          },
          ...(view === "deleted"
            ? [{ title: "Deleted", dataIndex: "deletedAt", render: (value: string | null) => formatDateTime(value) }]
            : []),
        ]}
      />
    </ConfigProvider>
  );


  return (
    <div className="p-4 md:p-6">
      {/* Title on the left, the actions on the right, the command bar between them (or under them). */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 xl:flex-nowrap">
        <h1 className="shrink-0 text-[1.7rem] font-semibold tracking-tight text-slate-800">Airports</h1>
        {/* The command bar (search, filters, then the views at its right end) sits between the title and the actions
            from xl; narrower, it is a centred row of its own under them. From lg it is one pill-shaped row; narrower, it
            stacks into rows: search, the two filters, the views. */}
        <ConfigProvider theme={BAR_THEME}>
          {/* From xl the bar sits between the title and the actions, which stay at the far right; narrower it is a
              full-width row of its own under them (capped at 5xl itself, it could otherwise fit beside them and push
              the actions next to the title). */}
          <div className="order-last w-full xl:order-none xl:w-auto xl:flex-1">
            <div
              className={`mx-auto flex w-full max-w-5xl flex-wrap items-center gap-2 rounded-2xl border border-brand-100 bg-white p-2 lg:flex-nowrap lg:rounded-full lg:p-1.5 lg:pl-3 ${LIFT}`}
            >
              <div className="w-full lg:w-auto lg:min-w-[12rem] lg:flex-1">{searchBox("!w-full")}</div>
              <span className="mx-1 hidden h-6 w-px shrink-0 bg-slate-200 lg:block" />
              <div className="flex w-full items-center gap-2 lg:w-auto">
                {answerSelect("!min-w-0 flex-1 lg:!w-44 lg:flex-none")}
                {mailingSelect("!min-w-0 flex-1 lg:!w-44 lg:flex-none")}
                {clearButton}
              </div>
              {canSeeDeleted && (
                <>
                  <span className="mx-1 hidden h-6 w-px shrink-0 bg-slate-200 lg:block" />
                  <PillNav<View>
                    ariaLabel="Airports to show"
                    value={view}
                    options={VIEWS}
                    onChange={chooseView}
                    stretch
                    className="w-full lg:w-auto"
                  />
                </>
              )}
            </div>
          </div>
        </ConfigProvider>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {/* B85, B86: the imports and the Exports page have no menu tab; they are reached from here. The Exports page
              is for data.export or a superadmin (the bank export), as its route; it gets the list's filters. */}
          {(can("data.export") || isSuperadmin) && (
            <Button onClick={() => navigate("/onboarding/exports", { state: { airportFilters: filters } })}>Export</Button>
          )}
          {can("import.upload") && <Button onClick={() => navigate("/onboarding/import")}>Import</Button>}
          {can("airports.edit") && (
            <Button type="primary" disabled={!meta} onClick={() => setAdding(true)}>
              Add airport
            </Button>
          )}
        </div>
      </div>
      {metaError && <Alert type="warning" showIcon message={metaError} className="!mt-4" />}
      {error && <Alert type="error" showIcon message={error} className="!mt-4" />}

      <div ref={tableCard} className={`mt-5 overflow-hidden rounded-2xl border border-brand-100 bg-white ${LIFT} ${TABLE_HEAD}`}>
        {table}
      </div>

      {adding && meta && <AirportCreateModal operatorTypes={meta.operatorTypes} onClose={() => setAdding(false)} />}
    </div>
  );
};

export default AirportsList;
