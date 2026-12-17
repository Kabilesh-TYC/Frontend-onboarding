import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Button, Card, DatePicker, Progress, Spin, Table, Tag, Tooltip } from "antd";
import { Info } from "lucide-react";
import dayjs from "dayjs";
import pyservices from "../../../pyservices/client";
import { useCan } from "../access";
import { errorText, formatDateTime } from "../format";
import { valueLabel } from "../meta";
import type { AiCallItem, AiUsage as AiUsageSummary, Page } from "../types";

const PAGE_SIZE = 50;

/** The `core_ai_calls` statuses (ck_cai_status); the API has no option list for them. */
const AI_STATUSES: { value: string; label: string; color: string }[] = [
  { value: "success", label: "Read", color: "green" },
  { value: "error", label: "Failed", color: "red" },
  { value: "skipped_budget", label: "Skipped: budget used up", color: "gold" },
];

const PROVIDERS: Record<string, string> = { openai: "OpenAI", anthropic: "Anthropic" };

const providerModel = (provider: string, model: string): string => `${PROVIDERS[provider] ?? valueLabel(provider)} · ${model}`;

/** The current month in Asia/Kolkata as YYYY-MM ("en-CA" gives "2026-10"). */
const currentMonth = (): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).format(new Date());

const formatCount = (value: number | null | undefined): string =>
  value === null || value === undefined ? "—" : value.toLocaleString("en-IN");

/** "$1.25"; small amounts keep four decimals ("$0.0031") so a single call is not shown as $0.00. */
const formatUsd = (value: number | null | undefined): string => {
  if (value === null || value === undefined) return "—";
  if (value === 0) return "$0.00";
  return `$${value.toFixed(Math.abs(value) < 0.01 ? 4 : 2)}`;
};

const formatInr = (value: number): string => `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const formatDuration = (ms: number | null): string =>
  ms === null ? "—" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;

/** The page of a `related` record, for the types that have one (an import page needs `import.upload`). */
const relatedPath = (related: { type: string; id: string }, canImport: boolean): string | null => {
  switch (related.type) {
    case "airport":
      return `/onboarding/airports/${related.id}`;
    case "email":
      return `/onboarding/emails/${related.id}`;
    case "inbound_email":
      return `/onboarding/replies/${related.id}`;
    case "answer_set":
      return `/onboarding/answer-sets/${related.id}`;
    case "import":
      return canImport ? `/onboarding/import/${related.id}` : null;
    default:
      return null;
  }
};

const RELATED_LABELS: Record<string, string> = {
  inbound_email: "Open reply",
  answer_set: "Open answers",
  airport: "Open airport",
  email: "Open email",
  import: "Open import",
};

const Tile = ({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
    <div className="mt-1 text-2xl font-semibold text-slate-800">{value}</div>
    {note && <div className="mt-1 text-xs text-slate-500">{note}</div>}
  </div>
);

/**
 * PRD API §18 (B52, `ai_spend.view`): the month's AI usage (GET /ai/usage) and its calls (GET /ai/calls, newest first,
 * filtered by status, paged by the server). Counts, tokens and costs only — the API returns no content.
 */
const AiUsage = () => {
  const can = useCan();
  const navigate = useNavigate();
  const thisMonth = useMemo(currentMonth, []);
  const [month, setMonth] = useState(thisMonth);

  const [usage, setUsage] = useState<AiUsageSummary | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);

  const [statuses, setStatuses] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [calls, setCalls] = useState<Page<AiCallItem> | null>(null);
  const [callsError, setCallsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setUsage(null);
    setUsageError(null);
    pyservices
      .get<AiUsageSummary>("/onboarding/ai/usage", { params: { month } })
      .then(({ data }) => live && setUsage(data))
      .catch((err) => live && setUsageError(errorText(err)));
    return () => {
      live = false;
    };
  }, [month]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setCallsError(null);
    const params: Record<string, string | number> = { month, page, limit: PAGE_SIZE };
    if (statuses.length) params.status = statuses.join(",");
    pyservices
      .get<Page<AiCallItem>>("/onboarding/ai/calls", { params })
      .then(({ data }) => live && setCalls(data))
      .catch((err) => {
        if (!live) return;
        setCalls(null);
        setCallsError(errorText(err));
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [month, statuses, page]);

  const chooseMonth = (value: string) => {
    setMonth(value);
    setPage(1);
  };

  const toggleStatus = (value: string) => {
    setStatuses((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]));
    setPage(1);
  };

  const spentPercent = usage
    ? usage.budgetUsd > 0
      ? Math.min(100, (usage.estimatedCostUsd / usage.budgetUsd) * 100)
      : 100
    : 0;
  const nothingLeft = usage !== null && usage.budgetLeftUsd <= 0;
  const canImport = can("import.upload");
  const monthName = dayjs(`${month}-01`).format("MMMM YYYY");
  const isThisMonth = month === thisMonth;

  return (
    <div className="grid gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">
            AI usage
            <Tooltip title="What reading replies with AI cost. Only counts and costs are kept here, never the text of a reply.">
              <Info size={16} className="ml-2 inline-block align-middle text-slate-400 hover:text-slate-600" />
            </Tooltip>
          </h1>
        </div>
        <DatePicker
          picker="month"
          format="MMMM YYYY"
          allowClear={false}
          value={dayjs(`${month}-01`)}
          disabledDate={(date) => date.format("YYYY-MM") > thisMonth}
          onChange={(date) => date && chooseMonth(date.format("YYYY-MM"))}
          style={{ width: 180 }}
        />
      </div>

      {usageError && <Alert type="error" showIcon message={usageError} />}
      {!usage && !usageError && (
        <div className="flex justify-center p-6">
          <Spin />
        </div>
      )}
      {usage && (
        <>
          <Card className="shadow-sm" classNames={{ body: "!p-5" }}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Spent in {monthName}
                </div>
                <div className="mt-1 text-2xl font-semibold text-slate-800">
                  {formatUsd(usage.estimatedCostUsd)}
                  <span className="ml-2 text-base font-normal text-slate-500">
                    of {formatUsd(usage.budgetUsd)} budget · about {formatInr(usage.estimatedCostInr)}
                  </span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Left</div>
                <div className={`mt-1 text-2xl font-semibold ${nothingLeft ? "text-red-600" : "text-green-700"}`}>
                  {formatUsd(Math.max(0, usage.budgetLeftUsd))}
                </div>
              </div>
            </div>
            <Progress
              className="!mb-0 !mt-4"
              showInfo={false}
              percent={Math.round(spentPercent * 10) / 10}
              status={nothingLeft ? "exception" : "normal"}
            />
            <div className="mt-3 text-xs text-slate-500">
              {nothingLeft
                ? `Budget used up${isThisMonth ? ": AI is skipped until next month, replies are read by the rules only." : "."}`
                : `${isThisMonth ? "Using" : "Used"} ${providerModel(usage.provider, usage.model)}. Costs are estimates from the list prices in Settings.`}
            </div>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
              label="Replies sent to AI"
              value={formatCount(usage.calls)}
              note={`${formatCount(usage.succeeded)} read · ${formatCount(usage.errors)} failed`}
            />
            <Tile
              label="Skipped: budget used up"
              value={formatCount(usage.skippedBudget)}
              note="Read by the rules only"
            />
            <Tile
              label="Tokens sent"
              value={formatCount(usage.inputTokens)}
              note={`${formatCount(usage.cachedInputTokens)} of them cached (cheaper)`}
            />
            <Tile label="Tokens received" value={formatCount(usage.outputTokens)} note="The answers AI read out" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="By day" size="small" className="shadow-sm">
              <Table<AiUsageSummary["byDay"][number]>
                size="small"
                rowKey="date"
                pagination={false}
                dataSource={usage.byDay}
                scroll={{ x: true, y: 240 }}
                locale={{ emptyText: `No AI use in ${monthName}.` }}
                columns={[
                  { title: "Day", dataIndex: "date", render: (value: string) => dayjs(value).format("ddd, D MMM") },
                  { title: "Replies", dataIndex: "calls", align: "right", render: (value: number) => formatCount(value) },
                  { title: "Cost", dataIndex: "costUsd", align: "right", render: (value: number) => formatUsd(value) },
                ]}
              />
            </Card>
            <Card title="By model" size="small" className="shadow-sm">
              <Table<AiUsageSummary["byModel"][number]>
                size="small"
                rowKey={(row) => `${row.provider}/${row.model}`}
                pagination={false}
                dataSource={usage.byModel}
                scroll={{ x: true }}
                locale={{ emptyText: `No AI use in ${monthName}.` }}
                columns={[
                  { title: "Model", key: "model", render: (_, row) => providerModel(row.provider, row.model) },
                  { title: "Replies", dataIndex: "calls", align: "right", render: (value: number) => formatCount(value) },
                  { title: "Cost", dataIndex: "costUsd", align: "right", render: (value: number) => formatUsd(value) },
                ]}
              />
            </Card>
          </div>
        </>
      )}

      <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-800">Each reply sent to AI</h2>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm text-slate-500">Show only</span>
          {AI_STATUSES.map((status) => {
            const on = statuses.includes(status.value);
            return (
              <Button
                key={status.value}
                size="small"
                shape="round"
                type={on ? "primary" : "default"}
                ghost={on}
                onClick={() => toggleStatus(status.value)}
              >
                {status.label}
              </Button>
            );
          })}
          {statuses.length > 0 && (
            <Button
              size="small"
              type="link"
              onClick={() => {
                setStatuses([]);
                setPage(1);
              }}
            >
              Clear
            </Button>
          )}
        </div>
      </div>
      {callsError && <Alert type="error" showIcon message={callsError} />}

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <Table<AiCallItem>
          size="small"
          rowKey="id"
          loading={loading}
          dataSource={calls?.items ?? []}
          scroll={{ x: true }}
          locale={{ emptyText: statuses.length ? "No replies with this result." : `No replies were sent to AI in ${monthName}.` }}
          pagination={{
            current: page,
            pageSize: PAGE_SIZE,
            total: calls?.total ?? 0,
            showSizeChanger: false,
            hideOnSinglePage: true,
            onChange: setPage,
            className: "!px-4",
          }}
          columns={[
            {
              title: "When",
              dataIndex: "occurredAt",
              className: "whitespace-nowrap",
              render: (value: string) => formatDateTime(value),
            },
            {
              title: "Result",
              dataIndex: "status",
              render: (value: string) => {
                const status = AI_STATUSES.find((option) => option.value === value);
                return (
                  <Tag color={status?.color ?? "default"} className="!m-0">
                    {status?.label ?? valueLabel(value)}
                  </Tag>
                );
              },
            },
            { title: "Model", key: "model", render: (_, row) => providerModel(row.provider, row.model) },
            {
              title: "Tokens sent / received",
              key: "tokens",
              align: "right",
              render: (_, row) => (
                <div>
                  <div>
                    {formatCount(row.inputTokens)} / {formatCount(row.outputTokens)}
                  </div>
                  {row.cachedInputTokens ? (
                    <div className="text-xs text-slate-500">{formatCount(row.cachedInputTokens)} cached</div>
                  ) : null}
                </div>
              ),
            },
            {
              title: "Cost",
              dataIndex: "estimatedCostUsd",
              align: "right",
              render: (value: number | null) => formatUsd(value),
            },
            {
              title: "Values hidden from AI",
              dataIndex: "maskedValuesCount",
              align: "right",
              render: (value: number | null) => formatCount(value),
            },
            {
              title: "Took",
              dataIndex: "durationMs",
              align: "right",
              className: "whitespace-nowrap",
              render: (value: number | null) => formatDuration(value),
            },
            {
              title: "",
              key: "related",
              align: "right",
              render: (_, row) => {
                if (!row.related) return null;
                const path = relatedPath(row.related, canImport);
                if (!path) return null;
                return (
                  <Button size="small" onClick={() => navigate(path)}>
                    {RELATED_LABELS[row.related.type] ?? "Open"}
                  </Button>
                );
              },
            },
          ]}
        />
      </div>
      </div>
    </div>
  );
};

export default AiUsage;
