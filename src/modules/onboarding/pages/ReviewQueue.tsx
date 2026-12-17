import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Button, Select, Table } from "antd";
import pyservices from "../../../pyservices/client";
import FlagTags from "../components/FlagTags";
import { answerSetFlagLinks } from "../flagLinks";
import { useCan } from "../access";
import PillNav from "../components/PillNav";
import StatusTag from "../components/StatusTag";
import { useFillHeight } from "../fillHeight";
import { errorText, formatDateTime } from "../format";
import { ANSWER_SET_STATUSES, CHANNELS, labelOf, PARSE_METHODS } from "../labels";
import type { AnswerSetListItem, Page } from "../types";

const PAGE_SIZE = 50;

type View = "needs_review" | "confirmed" | "rejected";

const VIEWS: { value: View; label: string }[] = [
  { value: "needs_review", label: "Waiting for review" },
  { value: "confirmed", label: "Confirmed" },
  { value: "rejected", label: "Rejected" },
];

/** The §11.2 flag filters, in the multi-select next to Refresh. */
const FLAG_FILTERS = [
  { key: "hasBankWarnings", label: "Bank warnings", hint: "A bank account check found a problem." },
  { key: "hasLowConfidence", label: "Answers to check", hint: "The AI was not sure about some answers it read." },
  { key: "aiSkippedBudget", label: "AI skipped", hint: "The AI budget ran out, so the reply was not read." },
] as const;

type FlagFilter = (typeof FLAG_FILTERS)[number]["key"];

/** "3 h ago", "2 days ago" — how long an answer has waited. */
const timeAgo = (value: string | null): string => {
  if (!value) return "";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

/**
 * PRD API §11.2 — GET /answer-sets. "Waiting for review" (status needs_review, oldest submitted first) is the queue;
 * Confirmed and Rejected list the reviewed sets, newest first. The "Needs attention" multi-select (what each flag
 * means and its count) sends hasBankWarnings, hasLowConfidence and aiSkippedBudget. A row opens the answer set.
 */
const ReviewQueue = () => {
  const navigate = useNavigate();
  // The table ends at the window's bottom; its rows scroll inside the card under a fixed header (as Airports, Emails).
  const { ref: tableCard, height: tableHeight } = useFillHeight();
  const can = useCan();
  const [view, setView] = useState<View>("needs_review");
  const [flagFilters, setFlagFilters] = useState<FlagFilter[]>([]);
  const [flagMenuOpen, setFlagMenuOpen] = useState(false);
  const [flagCounts, setFlagCounts] = useState<Partial<Record<FlagFilter, number>>>({});
  const [result, setResult] = useState<Page<AnswerSetListItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  const params = useMemo(() => {
    const next: Record<string, string | number> = {
      status: view,
      sort: view === "needs_review" ? "submittedAt" : "-submittedAt",
      page,
      limit: PAGE_SIZE,
    };
    for (const key of flagFilters) next[key] = "true";
    return next;
  }, [view, flagFilters, page]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await pyservices.get<Page<AnswerSetListItem>>("/onboarding/answer-sets", { params });
      setResult(data);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => {
    load();
  }, [load]);

  // While the flag list is open: how many sets of this view have each flag (each flag on its own).
  useEffect(() => {
    if (!flagMenuOpen) return;
    let live = true;
    Promise.all(
      FLAG_FILTERS.map(({ key }) =>
        pyservices
          .get<Page<AnswerSetListItem>>("/onboarding/answer-sets", { params: { status: view, [key]: "true", page: 1, limit: 1 } })
          .then(({ data }) => [key, data.total] as const)
          .catch(() => [key, undefined] as const),
      ),
    ).then((pairs) => {
      if (live) setFlagCounts(Object.fromEntries(pairs));
    });
    return () => {
      live = false;
    };
  }, [flagMenuOpen, view]);

  const waiting = view === "needs_review";
  const total = result?.total;

  // The flags as a multi-select box next to Refresh: each option says what it means and, while the list is open,
  // how many sets of this view have it; the chosen ones show as tags.
  const flagSelect = (
    <Select<FlagFilter[]>
      mode="multiple"
      allowClear
      placeholder="Needs attention"
      className="min-w-56"
      maxTagCount="responsive"
      value={flagFilters}
      onChange={(value) => {
        setPage(1);
        setFlagFilters(value);
      }}
      onDropdownVisibleChange={setFlagMenuOpen}
      popupMatchSelectWidth={300}
      options={FLAG_FILTERS.map((filter) => ({ value: filter.key, label: filter.label, hint: filter.hint }))}
      optionRender={(option) => (
        <div className="py-0.5">
          <div className="flex items-center justify-between gap-2">
            {option.label}
            {flagCounts[option.value as FlagFilter] !== undefined && (
              <span className="rounded-full bg-slate-100 px-2 text-xs text-slate-600">{flagCounts[option.value as FlagFilter]}</span>
            )}
          </div>
          <div className="whitespace-normal text-xs text-slate-500">{option.data.hint}</div>
        </div>
      )}
    />
  );

  return (
    <div className="p-4 md:p-6">
      {/* Title, the views in the middle, the actions on the right (as Emails). */}
      <div className="mb-5 mt-3 grid grid-cols-1 items-center gap-3 lg:grid-cols-[1fr_auto_1fr]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-800">Review queue</h1>
          {total !== undefined && (
            <div className="text-xs text-slate-500">
              {waiting
                ? `${total} answer${total === 1 ? "" : "s"} waiting for review`
                : `${total} ${view} answer${total === 1 ? "" : "s"}`}
            </div>
          )}
        </div>
        <div className="lg:justify-self-center">
          <PillNav<View>
            ariaLabel="Answer sets to show"
            value={view}
            options={VIEWS}
            onChange={(value) => {
              setPage(1);
              setView(value);
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-self-end">
          {flagSelect}
          <Button onClick={load} loading={loading}>
            Refresh
          </Button>
        </div>
      </div>

      {error && <Alert type="error" showIcon message={error} className="!mb-4" />}
      <div ref={tableCard} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <Table<AnswerSetListItem>
          rowKey="id"
          loading={loading}
          dataSource={result?.items ?? []}
          scroll={{ x: true, y: tableHeight }}
          rowClassName="cursor-pointer"
          onRow={(row) => ({ onClick: () => navigate(`/onboarding/answer-sets/${row.id}`) })}
          locale={{
            emptyText: `${waiting ? "Nothing waiting for review" : `No ${view} answers`}${flagFilters.length ? " with these flags" : ""}.`,
          }}
          pagination={{
            current: page,
            pageSize: PAGE_SIZE,
            total: total ?? 0,
            showSizeChanger: false,
            hideOnSinglePage: true,
            onChange: setPage,
            className: "!px-4",
          }}
          columns={[
            {
              title: "Airport",
              key: "airport",
              render: (_, row) => (
                <div>
                  <Link
                    to={`/onboarding/airports/${row.airport.id}`}
                    className="font-semibold"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {row.airport.icaoCode}
                  </Link>
                  <div className="text-slate-700">{row.airport.name}</div>
                </div>
              ),
            },
            {
              title: "Received",
              key: "received",
              render: (_, row) => (
                <div>
                  <div>
                    {labelOf(CHANNELS, row.channel).label}
                    <span className="ml-1 text-xs text-slate-500">· read by {labelOf(PARSE_METHODS, row.parseMethod).label.toLowerCase()}</span>
                  </div>
                  {row.submittedByEmail && <div className="text-xs text-slate-500">from {row.submittedByEmail}</div>}
                </div>
              ),
            },
            {
              title: waiting ? "Waiting since" : "Submitted",
              dataIndex: "submittedAt",
              className: "whitespace-nowrap",
              render: (value: string | null) => (
                <div>
                  <div>{formatDateTime(value)}</div>
                  {waiting && value && <div className="text-xs text-slate-500">{timeAgo(value)}</div>}
                </div>
              ),
            },
            ...(waiting
              ? []
              : [
                  {
                    title: "Reviewed",
                    key: "reviewed",
                    className: "whitespace-nowrap",
                    render: (_: unknown, row: AnswerSetListItem) => (
                      <div>
                        <StatusTag list={ANSWER_SET_STATUSES} value={row.status} />
                        <div className="text-xs text-slate-500">
                          {formatDateTime(row.reviewedAt)}
                          {row.reviewedBy?.name ? ` by ${row.reviewedBy.name}` : ""}
                        </div>
                      </div>
                    ),
                  },
                ]),
            {
              title: "Needs attention",
              key: "flags",
              render: (_, row) => <FlagTags flags={row.flags} none="Nothing flagged" links={answerSetFlagLinks(row.id, can("ai_spend.view"))} />,
            },
            {
              title: "",
              key: "open",
              align: "right",
              render: (_, row) => (
                <Button
                  size="small"
                  type={waiting ? "primary" : "default"}
                  onClick={(event) => {
                    event.stopPropagation();
                    navigate(`/onboarding/answer-sets/${row.id}`);
                  }}
                >
                  {waiting ? "Review" : "Open"}
                </Button>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
};

export default ReviewQueue;
