import { useContext, useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Button, Popover, Select, Table, Tag, Tooltip } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { AccessContext } from "../access";
import PillNav from "../components/PillNav";
import StatusTag from "../components/StatusTag";
import ZohoSubmissionModal from "../components/ZohoSubmissionModal";
import { useFillHeight } from "../fillHeight";
import { errorText, formatDateTime } from "../format";
import { MATCH_STATUSES, PROCESSING_STATUSES, REPLY_KINDS, REPLY_SOURCES, ZOHO_STATUSES } from "../labels";
import { answerSetKeys } from "../queries/answerSets";
import { dashboardKeys } from "../queries/dashboard";
import { inboxQuery, replyKeys, replyListQuery } from "../queries/replies";
import type { InboxFolder, ReplyListItem, ReplySource } from "../types";

const PAGE_SIZE = 50;
const RUN_POLL_MS = 3000;
const RUN_WAIT_MS = 120_000; // stop waiting after 2 min; the run still finishes in the worker

type JobRunState = { status: string; summary: Record<string, number> | null; error: string | null };

type View = "to_match" | "matched" | "ignored" | "all";

/** The tabs and the §14.1 `matchStatus` values each asks for ("To match" is the API default). */
const VIEWS: { value: View; label: string; statuses: string[] }[] = [
  { value: "to_match", label: "To match", statuses: ["unmatched", "ambiguous"] },
  { value: "matched", label: "Matched", statuses: ["matched"] },
  { value: "ignored", label: "Ignored", statuses: ["ignored"] },
  { value: "all", label: "All", statuses: MATCH_STATUSES.map((status) => status.value) },
];

/** B88: a form's row in place of a subject. */
const FORM_TITLES: Record<string, string> = {
  web_form: "Web form submission",
  zoho_form: "Zoho form submission",
};

/** "3 h ago", "2 days ago". */
const timeAgo = (value: string): string => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

/** "[Gmail]/All Mail" → "All Mail". */
const folderName = (folder: string): string => folder.replace(/^\[Gmail\]\//, "");

/** One mailbox folder's last check: a green dot when it works, red with the error when it keeps failing. */
const FolderStatus = ({ folder }: { folder: InboxFolder }) => {
  const failing = folder.consecutiveFailures > 0;
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className={`h-2 w-2 shrink-0 rounded-full ${failing ? "bg-red-500" : folder.lastSuccessAt ? "bg-green-500" : "bg-slate-300"}`} />
      <span className="font-medium text-slate-700">{folderName(folder.folder)}</span>
      <span className="text-slate-500">
        {failing ? (
          <Tooltip title={folder.lastError ?? undefined}>
            <span className="text-red-600">
              Failed {folder.consecutiveFailures} time{folder.consecutiveFailures === 1 ? "" : "s"} in a row
            </span>
          </Tooltip>
        ) : folder.lastCheckedAt ? (
          `checked ${formatDateTime(folder.lastCheckedAt)}`
        ) : (
          "not checked yet"
        )}
      </span>
    </div>
  );
};

/** "10:29 pm" today, else "29 Oct" (the exact time is in the popover). */
const shortWhen = (value: string): string => {
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

/**
 * §14.8 GET /inbox as one short line beside the page's buttons: a dot and the oldest folder check ("Mailbox checked
 * 10:29 pm"), red when a folder keeps failing; the mailbox and each folder's check open on click.
 */
const MailboxStatus = ({ inbox }: { inbox: InboxFolder[] }) => {
  const mailboxes = [...new Set(inbox.map((folder) => folder.mailbox))];
  const failing = inbox.some((folder) => folder.consecutiveFailures > 0);
  const checks = inbox.map((folder) => folder.lastCheckedAt);
  const oldest = checks.every(Boolean) ? [...(checks as string[])].sort()[0] : null;
  const dot = failing ? "bg-red-500" : oldest ? "bg-green-500" : "bg-slate-300";
  const text = failing
    ? "Mailbox check failing"
    : oldest
      ? `Mailbox checked ${shortWhen(oldest)}`
      : "Mailbox not checked yet";
  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      title={
        <span>
          Mailbox{mailboxes.length === 1 && <span className="ml-2 font-normal text-slate-600">{mailboxes[0]}</span>}
        </span>
      }
      content={
        <div className="grid gap-1.5">
          {inbox.length === 0 ? (
            <span className="text-sm text-slate-500">Not checked yet.</span>
          ) : (
            inbox.map((folder) => <FolderStatus key={`${folder.mailbox}/${folder.folder}`} folder={folder} />)
          )}
        </div>
      }
    >
      <button
        type="button"
        className={`flex items-center gap-2 whitespace-nowrap rounded-full px-2 py-1 text-sm hover:bg-white/70 ${failing ? "text-red-600" : "text-slate-500"}`}
      >
        <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
        {text}
      </button>
    </Popover>
  );
};

/**
 * PRD API §14.1 GET /replies (newest first) in tabs by match status, with the count beside the tabs, and §14.8 GET
 * /inbox as one line beside the page's buttons (MailboxStatus). B88: the list holds emails, web form and Zoho form
 * entries, with a "Received by" filter; an email opens the reply, a form its answers, a Zoho entry without answers
 * (`?zoho=<id>` too, from the dashboard) its panel, where it is matched to an airport.
 */
const Replies = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const zohoId = searchParams.get("zoho");
  const [sources, setSources] = useState<ReplySource[]>([]);
  // The table ends at the window's bottom; its rows scroll inside the card under a fixed header (as Airports, Emails).
  const { ref: tableCard, height: tableHeight } = useFillHeight();
  const [view, setView] = useState<View>("to_match");
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const { isSuperadmin } = useContext(AccessContext);
  const [fetching, setFetching] = useState(false);
  const unmounted = useRef(false);
  useEffect(
    () => () => {
      unmounted.current = true;
    },
    [],
  );

  const statuses = VIEWS.find((item) => item.value === view)?.statuses ?? [];
  // The shown page stays while the next one loads (a tab, filter or page change).
  const list = useQuery({
    ...replyListQuery({
      matchStatus: statuses.join(","),
      source: sources.length ? sources.join(",") : undefined,
      sort: "-receivedAt",
      page,
      limit: PAGE_SIZE,
    }),
    placeholderData: keepPreviousData,
  });
  const inboxResult = useQuery(inboxQuery());
  const result = list.data;
  const inbox = inboxResult.data ?? [];
  const loadError = list.error ?? inboxResult.error;
  const error = loadError ? errorText(loadError) : null;
  const loading = list.isFetching || inboxResult.isFetching;
  const reload = () => {
    list.refetch();
    inboxResult.refetch();
  };

  /** After a mailbox check or a Zoho match: the replies and mailbox strip, the review queue and the dashboard. */
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: replyKeys.all }),
      queryClient.invalidateQueries({ queryKey: answerSetKeys.all }),
      queryClient.invalidateQueries({ queryKey: dashboardKeys.all }),
    ]);

  /**
   * PRD API POST /jobs/inbox_reader/run (superadmin): queues a mailbox check now; the worker takes it on its next tick.
   * Then GET /jobs/runs/{id} every 3 s until it has finished, and the list and mailbox strip reload.
   */
  const fetchNow = async () => {
    setFetching(true);
    try {
      const { data } = await pyservices.post<{ runId: string }>("/onboarding/jobs/inbox_reader/run", {});
      const until = Date.now() + RUN_WAIT_MS;
      let run: JobRunState | null = null;
      while (!unmounted.current && Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, RUN_POLL_MS));
        ({ data: run } = await pyservices.get<JobRunState>(`/onboarding/jobs/runs/${data.runId}`));
        if (run.status !== "queued" && run.status !== "running") break;
      }
      if (unmounted.current) return;
      if (!run || run.status === "queued" || run.status === "running") {
        toast("The mailbox check is still running. Refresh in a minute.");
      } else if (run.status === "succeeded") {
        const stored = run.summary?.messagesStored ?? 0;
        const failed = run.summary?.foldersFailed ?? 0;
        if (failed > 0) toast.error(`Mailbox checked, but ${failed} folder${failed === 1 ? "" : "s"} failed.`);
        else if (stored) toast.success(`Mailbox checked: ${stored} new email${stored === 1 ? "" : "s"}.`);
        else toast.success("Mailbox checked: nothing new.");
      } else {
        toast.error(run.error ? `The mailbox check failed: ${run.error}` : "The mailbox check failed.");
      }
      await refresh();
    } catch (err) {
      if (!unmounted.current) toast.error(errorText(err));
    } finally {
      if (!unmounted.current) setFetching(false);
    }
  };

  const total = result?.total;
  const toMatch = view === "to_match";

  /** An email opens the reply; a form its answers (back to Replies from there), else the Zoho entry's panel. */
  const openRow = (row: ReplyListItem) => {
    if (row.source === "email") navigate(`/onboarding/replies/${row.id}`);
    else if (row.answerSetId) navigate(`/onboarding/answer-sets/${row.answerSetId}?from=replies`);
    else setSearchParams({ zoho: row.id });
  };
  const closeZoho = () => setSearchParams({}, { replace: true });

  return (
    <div className="p-4 md:p-6">
      {/* Title, the views in the middle, the actions on the right (as Emails). */}
      <div className="mb-5 mt-3 grid grid-cols-1 items-center gap-3 lg:grid-cols-[1fr_auto_1fr]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-800">Replies</h1>
          {total !== undefined && (
            <div className="text-xs text-slate-500">
              {total} {toMatch ? `repl${total === 1 ? "y" : "ies"} to match` : `repl${total === 1 ? "y" : "ies"}`}
            </div>
          )}
        </div>
        <div className="lg:justify-self-center">
          <PillNav<View>
            ariaLabel="Replies to show"
            value={view}
            options={VIEWS}
            onChange={(value) => {
              setPage(1);
              setView(value);
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap lg:justify-self-end">
          <Select<ReplySource[]>
            mode="multiple"
            allowClear
            placeholder="Received by"
            className="min-w-44"
            maxTagCount="responsive"
            value={sources}
            onChange={(value) => {
              setPage(1);
              setSources(value);
            }}
            options={REPLY_SOURCES.map((source) => ({ value: source.value as ReplySource, label: source.label }))}
          />
          <MailboxStatus inbox={inbox} />
          {/* A superadmin's Fetch now checks the mailbox and then reloads the list, so it stands in for Refresh. */}
          {isSuperadmin ? (
            <Button onClick={fetchNow} loading={fetching}>
              {fetching ? "Fetching…" : "Fetch now"}
            </Button>
          ) : (
            <Button onClick={reload} loading={loading}>
              Refresh
            </Button>
          )}
        </div>
      </div>
      {error && <Alert type="error" showIcon message={error} className="!mb-4" />}


      <div ref={tableCard} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <Table<ReplyListItem>
          rowKey="id"
          loading={loading}
          dataSource={result?.items ?? []}
          scroll={{ x: true, y: tableHeight }}
          rowClassName="cursor-pointer"
          onRow={(row) => ({ onClick: () => openRow(row) })}
          locale={{ emptyText: toMatch ? "Nothing to match. Every reply is tied to an airport." : "No replies here." }}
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
              title: "Received",
              dataIndex: "receivedAt",
              className: "whitespace-nowrap",
              render: (value: string) => (
                <div>
                  <div>{formatDateTime(value)}</div>
                  <div className="text-xs text-slate-500">{timeAgo(value)}</div>
                </div>
              ),
            },
            {
              title: "Received by",
              dataIndex: "source",
              render: (value: string) => <StatusTag list={REPLY_SOURCES} value={value} />,
            },
            {
              title: "From",
              key: "from",
              render: (_, row) => (
                <div className="max-w-56">
                  {row.fromAddress ? (
                    <>
                      <div className="truncate">{row.fromName || row.fromAddress}</div>
                      {row.fromName && <div className="truncate text-xs text-slate-500">{row.fromAddress}</div>}
                    </>
                  ) : (
                    <span className="text-slate-400">No email given</span>
                  )}
                </div>
              ),
            },
            {
              title: "Subject",
              key: "subject",
              render: (_, row) => (
                <div className="max-w-md">
                  <div className="truncate font-medium text-slate-800" title={row.subject ?? undefined}>
                    {row.source === "email" ? row.subject || "(no subject)" : FORM_TITLES[row.source]}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {row.kind && <StatusTag list={REPLY_KINDS} value={row.kind} />}
                    {row.replaced && (
                      <Tooltip title="The airport sent the form again; the newer entry is the one to review.">
                        <Tag>Replaced</Tag>
                      </Tooltip>
                    )}
                    {row.attachmentCount > 0 && (
                      <span className="text-xs text-slate-500">
                        {row.attachmentCount} attachment{row.attachmentCount === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                </div>
              ),
            },
            {
              title: "Airport",
              key: "match",
              render: (_, row) => (
                <div>
                  {row.airport ? (
                    <Link
                      to={`/onboarding/airports/${row.airport.id}`}
                      className="font-semibold"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {row.airport.icaoCode}
                    </Link>
                  ) : (
                    <StatusTag list={MATCH_STATUSES} value={row.matchStatus} />
                  )}
                  {row.airport && row.matchStatus !== "matched" && (
                    <div className="mt-1">
                      <StatusTag list={MATCH_STATUSES} value={row.matchStatus} />
                    </div>
                  )}
                </div>
              ),
            },
            {
              title: "Answers",
              key: "processing",
              render: (_, row) =>
                row.answerSetId ? (
                  <Button
                    size="small"
                    color="green"
                    variant="outlined"
                    onClick={(event) => {
                      event.stopPropagation();
                      navigate(`/onboarding/answer-sets/${row.answerSetId}`);
                    }}
                  >
                    View answers
                  </Button>
                ) : row.processingStatus ? (
                  <StatusTag list={PROCESSING_STATUSES} value={row.processingStatus} />
                ) : row.zohoStatus === "unmatched" ? (
                  // Its answers stay on the entry (encrypted) until it is matched; then they are made for review.
                  <Tooltip title="Its answers are kept. They are ready for review once the entry is matched to an airport.">
                    <Tag>Kept until matched</Tag>
                  </Tooltip>
                ) : row.zohoStatus ? (
                  <StatusTag list={ZOHO_STATUSES} value={row.zohoStatus} />
                ) : null,
            },
            {
              title: "",
              key: "open",
              align: "right",
              render: (_, row) => (
                <Button
                  size="small"
                  type={toMatch ? "primary" : "default"}
                  onClick={(event) => {
                    event.stopPropagation();
                    openRow(row);
                  }}
                >
                  {toMatch ? "Match" : "Open"}
                </Button>
              ),
            },
          ]}
        />
      </div>

      {zohoId && (
        <ZohoSubmissionModal
          key={zohoId}
          id={zohoId}
          onClose={closeZoho}
          onMatched={() => {
            closeZoho();
            refresh();
          }}
        />
      )}
    </div>
  );
};

export default Replies;
