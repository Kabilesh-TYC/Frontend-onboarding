import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Alert, Card, Progress, Spin, Table, Tag, Tooltip } from "antd";
import { useQuery } from "@tanstack/react-query";
import { useCan } from "../access";
import PeekTile, { type PeekRow, type PeekStory } from "../components/PeekTile";
import { formatDateTime, loadErrorText } from "../format";
import { EMAIL_KINDS, labelOf } from "../labels";
import { valueLabel } from "../meta";
import { answerSetListQuery } from "../queries/answerSets";
import { bankNoticeListQuery } from "../queries/bankNotices";
import { dashboardQuery, notDeliveredQuery } from "../queries/dashboard";
import { useRefreshAll } from "../queryClient";
import { replyListQuery } from "../queries/replies";
import type { AnswerSetListItem, BankNoticeItem, EmailListItem, Page, ReplyListItem } from "../types";

/** Plain names for the worker jobs (the API sends the job keys). */
const JOB_LABELS: Record<string, string> = {
  scheduler: "Scheduler",
  sender: "Email sender",
  inbox_reader: "Inbox reader",
  bank_validation: "Bank account checks",
  retention_cleanup: "Data clean-up",
  reencryption: "Re-encryption",
  mail_check: "Mail connection test",
};

/** What each worker job does, shown on hover. */
const JOB_HELP: Record<string, string> = {
  scheduler: "Every 5 minutes: sends new requests when due, queues reminders, pauses airports that stop answering and closes requests without a response.",
  sender: "Every minute while emails wait: sends them in the sending hours and within the daily and hourly limits.",
  inbox_reader: "Every minute when due: reads the mailbox, links replies to airports, reads the answers and handles forward requests and bounces.",
  bank_validation: "Every minute while checks wait: checks the bank accounts in answers (IFSC, then the verification service if set).",
  retention_cleanup: "Daily from 2 am: deletes email contents, uploads and logs past their keep-until date; anything under review is kept.",
  reencryption: "Only when started by hand: re-encrypts stored secrets with the current key after a key change.",
  mail_check: "When Test connection is pressed in Settings: signs in to the mail account and opens its folders, sending nothing.",
};

const JOB_STATUS_COLORS: Record<string, string> = { succeeded: "green", failed: "red", running: "blue" };

/** The airport answer statuses (PRD API §4.2) in the order shown, with their dot colour. */
const AIRPORT_STATUSES = [
  { key: "inReview", value: "in_review", label: "Answers to review", dot: "bg-amber-500" },
  { key: "awaitingAnswer", value: "awaiting_answer", label: "Waiting for answer", dot: "bg-brand-500" },
  { key: "upToDate", value: "up_to_date", label: "Up to date", dot: "bg-green-500" },
  { key: "neverAsked", value: "never_asked", label: "Not asked yet", dot: "bg-slate-400" },
  { key: "noResponse", value: "no_response", label: "No answer", dot: "bg-orange-500" },
  { key: "notContactable", value: "not_contactable", label: "Can't be emailed", dot: "bg-red-500" },
] as const;

const formatTime = (value: string | null | undefined): string => (value ? formatDateTime(value) : "Never");

const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

/** An underline drawn from the left when the nearest `group` is hovered: a 2px line in the text colour. */
const DrawnLine = ({ children }: { children: ReactNode }) => (
  <span className="relative inline-block after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-current after:transition-transform after:duration-300 after:ease-out after:content-[''] group-hover:after:scale-x-100">
    {children}
  </span>
);

const PEEK_LIMIT = 5;

const airportName = (airport: { icaoCode: string; name: string }) => `${airport.icaoCode} · ${airport.name}`;

/** The quick peeks of the four top tiles (PeekTile): the first rows of the list each tile opens. */
/** What each top tile is about, for its pop-up. */
const STORIES: Record<"review" | "replies" | "notices" | "failed", PeekStory> = {
  review: {
    headline: (count) => (count === 1 ? "answer is waiting for your review" : "answers are waiting for your review"),
    cta: "Go to the answers",
    empty: "No answers are waiting. New ones show up here as airports reply.",
  },
  replies: {
    headline: (count) => (count === 1 ? "reply could not be linked to an airport" : "replies could not be linked to an airport"),
    cta: "Go to replies",
    empty: "Every reply is linked to an airport.",
  },
  notices: {
    headline: (count) => (count === 1 ? "bank notice needs approval before it is sent" : "bank notices need approval before they are sent"),
    cta: "Go to bank notices",
    empty: "No notices are waiting for approval.",
  },
  failed: {
    headline: (count) => (count === 1 ? "email was not delivered in the last 7 days" : "emails were not delivered in the last 7 days"),
    cta: "Go to emails",
    empty: "Every email of the last 7 days was delivered.",
    listTitle: "Latest",
  },
};

const peekReview = answerSetListQuery({ status: "needs_review", sort: "submittedAt", limit: PEEK_LIMIT });
const peekReplies = replyListQuery({ matchStatus: "unmatched,ambiguous", sort: "-receivedAt", limit: PEEK_LIMIT });
const peekNotices = bankNoticeListQuery({ status: "awaiting_approval", limit: PEEK_LIMIT });

/** The first rows of each tile's list, as the pop-up shows them (each query's `select`). */
const reviewRows = (page: Page<AnswerSetListItem>): PeekRow[] =>
  page.items.map((item) => ({
    key: item.id,
    title: airportName(item.airport),
    meta: item.channel === "email_reply" ? "Sent by replying to our email" : item.channel === "hosted_form" ? "Sent through the web form" : valueLabel(item.channel),
    at: item.submittedAt,
    to: `/onboarding/answer-sets/${item.id}`,
  }));

// B88: an unmatched Zoho form entry opens its panel on the Replies page.
const replyRows = (page: Page<ReplyListItem>): PeekRow[] =>
  page.items.map((item) => ({
    key: item.id,
    title: item.source === "email" ? item.subject || "(no subject)" : "Zoho form submission",
    meta: !item.fromAddress
      ? "No email given"
      : item.fromName
        ? `From ${item.fromName} <${item.fromAddress}>`
        : `From ${item.fromAddress}`,
    at: item.receivedAt,
    to: item.source === "email" ? `/onboarding/replies/${item.id}` : `/onboarding/replies?zoho=${item.id}`,
  }));

const noticeRows = (page: Page<BankNoticeItem>): PeekRow[] =>
  page.items.map((item) => ({
    key: item.id,
    title: airportName(item.airport),
    meta: item.subject,
    at: item.createdAt,
    to: `/onboarding/emails/${item.id}`,
  }));

/** Failed and bounced emails together, newest first: what happened, then which email it was. */
const notDeliveredRows = ({ failed, bounced }: { failed: EmailListItem[]; bounced: EmailListItem[] }): PeekRow[] => {
  const kind = (item: EmailListItem) =>
    `${labelOf(EMAIL_KINDS, item.kind).label}${item.sequenceInCycle ? ` ${item.sequenceInCycle}` : ""}`;
  const rows = [
    ...failed.map((item) => ({ item, at: item.failedAt, meta: `Could not be sent · ${kind(item)} · ${plural(item.attemptCount, "try", "tries")}` })),
    ...bounced.map((item) => ({ item, at: item.sentAt, meta: `Bounced · ${kind(item)}` })),
  ];
  return rows
    .sort((a, b) => Date.parse(b.at ?? "") - Date.parse(a.at ?? ""))
    .slice(0, PEEK_LIMIT)
    .map(({ item, at, meta }) => ({
      key: item.id,
      title: airportName(item.airport),
      meta,
      at,
      to: `/onboarding/emails/${item.id}`,
    }));
};

/** A label on the left, its value on the right. */
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-4 border-b border-slate-100 py-2 text-sm last:border-b-0">
    <span className="text-slate-500">{label}</span>
    <span className="text-right font-medium text-slate-800">{children}</span>
  </div>
);

/** A link that opens a page, for card headers: the same blue text as the "Open" of the cards at the top. */
const OpenButton = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="group text-sm font-medium !text-brand-700 hover:!text-brand-800">
    <DrawnLine>{children}</DrawnLine>
  </Link>
);

/** PRD API §6.1 — GET /dashboard. */
const OnboardingDashboard = () => {
  const can = useCan();
  // Fetched again every minute while open (dashboardQuery), when the tab gets focus, and by Refresh (everything on it).
  const refresh = useRefreshAll();
  const { data: dashboard, error: loadError, isFetching } = useQuery(dashboardQuery());
  // Bounced emails of the last week, added to the failed ones the dashboard counts (the tile's number); without them
  // the number would be too low, so their error shows too.
  const { data: notDelivered, error: notDeliveredError } = useQuery(notDeliveredQuery());
  const error = loadErrorText(loadError, notDeliveredError);

  const mailing = dashboard?.mailing;
  const notDeliveredCount = (mailing?.failedLast7Days ?? 0) + (notDelivered?.bounced.length ?? 0);
  const byStatus = dashboard?.airports.byAnswerStatus;
  const review = dashboard?.review;
  const sentPercent =
    mailing && mailing.today.dailyLimit > 0 ? (mailing.today.addressesSent / mailing.today.dailyLimit) * 100 : 0;
  const aiSpend = dashboard?.aiSpend;
  const aiPercent = aiSpend && aiSpend.budgetUsd > 0 ? (aiSpend.spentUsd / aiSpend.budgetUsd) * 100 : 0;

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Onboarding dashboard</h1>
          {dashboard && <div className="text-xs text-slate-500">Updated {formatDateTime(dashboard.generatedAt)}</div>}
        </div>
        <button
          type="button"
          onClick={() => refresh()}
          disabled={isFetching}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:border-brand-400 hover:text-brand-700 disabled:cursor-wait disabled:opacity-60"
        >
          {isFetching ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error && <Alert type="error" showIcon message={error} className="!mb-4" />}
      <Spin spinning={!dashboard && !error}>
        {dashboard && mailing && byStatus && review && (
          <div className="space-y-4">
            {!mailing.enabled && (
              <Alert
                type="warning"
                showIcon
                message="Mailing is switched off: no requests or reminders are being sent."
                action={can("mailing.toggle") ? <OpenButton to="/onboarding/settings">Settings</OpenButton> : undefined}
              />
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <PeekTile
                label="Answers to review"
                value={review.needsReview}
                tone={review.needsReview > 0 ? "attention" : "default"}
                hint={review.oldestSubmittedAt ? `Oldest from ${formatDateTime(review.oldestSubmittedAt)}` : "Nothing waiting"}
                to="/onboarding/review"
                query={{ ...peekReview, select: reviewRows }}
                story={STORIES.review}
              />
              <PeekTile
                label="Unmatched replies"
                value={dashboard.replies.unmatched}
                tone={dashboard.replies.unmatched > 0 ? "attention" : "default"}
                hint="Not linked to an airport yet"
                to="/onboarding/replies"
                query={{ ...peekReplies, select: replyRows }}
                story={STORIES.replies}
              />
              <PeekTile
                label="Bank notices to approve"
                value={review.bankNoticesAwaitingApproval}
                tone={review.bankNoticesAwaitingApproval > 0 ? "attention" : "default"}
                hint={`${plural(review.bankWarnings, "bank warning")} in answers`}
                to="/onboarding/bank-notices"
                query={{ ...peekNotices, select: noticeRows }}
                story={STORIES.notices}
              />
              <PeekTile
                label="Not delivered, last 7 days"
                value={notDeliveredCount}
                tone={notDeliveredCount > 0 ? "danger" : "default"}
                hint={plural(mailing.bouncedRecipients, "address", "addresses") + " still bouncing"}
                to="/onboarding/emails"
                query={{ ...notDeliveredQuery(), select: notDeliveredRows }}
                story={STORIES.failed}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card
                title={`Airports · ${dashboard.airports.total}`}
                className="h-full"
                extra={<OpenButton to="/onboarding/airports">All airports</OpenButton>}
              >
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {AIRPORT_STATUSES.map((status) => (
                    <Link
                      key={status.key}
                      to={`/onboarding/airports?answerStatus=${status.value}`}
                      className="rounded-lg border border-slate-200 p-3 !transition !duration-200 !ease-out hover:-translate-y-0.5 hover:border-brand-400 hover:bg-brand-50 hover:shadow-md motion-reduce:hover:translate-y-0"
                    >
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${status.dot}`} />
                        {status.label}
                      </div>
                      <div className="mt-1 text-2xl font-semibold text-slate-800">{byStatus[status.key]}</div>
                    </Link>
                  ))}
                </div>
              </Card>

              <Card title="Mailing" className="h-full" extra={<OpenButton to="/onboarding/emails">All emails</OpenButton>}>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  {mailing.enabled ? <Tag color="green">Sending on</Tag> : <Tag color="red">Sending off</Tag>}
                  {mailing.windowOpen ? (
                    <Tag color="blue">Sending hours: open now</Tag>
                  ) : (
                    <Tag>Sending hours start {formatTime(mailing.nextWindowAt)}</Tag>
                  )}
                </div>
                <div className="mb-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Sent today</span>
                    <span className="font-medium text-slate-800">
                      {mailing.today.addressesSent} of {mailing.today.dailyLimit} addresses
                    </span>
                  </div>
                  <Progress percent={Math.min(100, Math.round(sentPercent))} showInfo={false} size="small" />
                </div>
                <Row label="Waiting to send">{mailing.queued}</Row>
                <Row label="Delivery not confirmed">{mailing.unknown}</Row>
                <Row label="Paused airports">{mailing.pausedAirports}</Row>
              </Card>

              <Card title="Inbox" className="h-full" extra={<OpenButton to="/onboarding/replies">All replies</OpenButton>}>
                <Row label="Last checked">{formatTime(dashboard.inbox.lastCheckAt)}</Row>
                <Row label="Last successful check">{formatTime(dashboard.inbox.lastSuccessAt)}</Row>
                <Row label="Failed checks in a row">
                  {dashboard.inbox.consecutiveFailures > 0 ? (
                    <Tag color="red">{dashboard.inbox.consecutiveFailures}</Tag>
                  ) : (
                    <Tag color="green">None</Tag>
                  )}
                </Row>
              </Card>

              {(aiSpend || dashboard.bankValidationSpend) && (
                <Card
                  title="Spend this month"
                  className="h-full"
                  extra={can("ai_spend.view") ? <OpenButton to="/onboarding/ai-usage">AI usage</OpenButton> : undefined}
                >
                  {aiSpend && (
                    <div className="mb-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-500">AI reading of replies</span>
                        <span className="font-medium text-slate-800">
                          ${aiSpend.spentUsd.toFixed(2)} of ${aiSpend.budgetUsd.toFixed(2)}
                          <span className="ml-1 text-xs font-normal text-slate-500">(₹{aiSpend.spentInr.toFixed(2)})</span>
                        </span>
                      </div>
                      <Progress
                        percent={Math.min(100, Math.round(aiPercent))}
                        status={aiPercent >= 100 ? "exception" : "normal"}
                        showInfo={false}
                        size="small"
                      />
                    </div>
                  )}
                  {dashboard.bankValidationSpend && (
                    <Row label="Bank account checks">
                      ₹{dashboard.bankValidationSpend.spentInr.toFixed(2)}
                      {dashboard.bankValidationSpend.budgetInr > 0 ? (
                        ` of ₹${dashboard.bankValidationSpend.budgetInr.toFixed(2)}`
                      ) : (
                        <span className="ml-1 text-xs font-normal text-slate-500">(no budget set)</span>
                      )}
                    </Row>
                  )}
                </Card>
              )}
            </div>

            {dashboard.jobs && (
              <Card title="Background jobs">
                <Table
                  size="small"
                  rowKey="job"
                  pagination={false}
                  dataSource={dashboard.jobs}
                  scroll={{ x: true }}
                  columns={[
                    {
                      title: "Job",
                      dataIndex: "job",
                      render: (value: string) => {
                        const label = JOB_LABELS[value] ?? valueLabel(value);
                        return JOB_HELP[value] ? (
                          <Tooltip
                            title={JOB_HELP[value]}
                            placement="right"
                            mouseLeaveDelay={0}
                            styles={{ root: { maxWidth: 420 } }}
                          >
                            <span className="cursor-help border-b border-dotted border-slate-400">{label}</span>
                          </Tooltip>
                        ) : (
                          label
                        );
                      },
                    },
                    { title: "Last run", dataIndex: "lastRunAt", render: (value: string | null) => formatTime(value) },
                    {
                      title: "Result",
                      dataIndex: "lastStatus",
                      render: (value: string | null) =>
                        value ? (
                          <Tag color={JOB_STATUS_COLORS[value] ?? "default"}>{valueLabel(value)}</Tag>
                        ) : (
                          <Tag>Not run yet</Tag>
                        ),
                    },
                  ]}
                />
              </Card>
            )}
          </div>
        )}
      </Spin>
    </div>
  );
};

export default OnboardingDashboard;
