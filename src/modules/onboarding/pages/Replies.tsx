import { useContext, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Button, ConfigProvider, Popover, Select, Table, Tag, Tooltip } from "antd";
import { Paperclip } from "lucide-react";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { AccessContext } from "../access";
import EmailsSwitch from "../components/EmailsSwitch";
import IcaoLink from "../components/IcaoLink";
import PillNav from "../components/PillNav";
import StatusTag from "../components/StatusTag";
import ZohoSubmissionModal from "../components/ZohoSubmissionModal";
import { useFillHeight } from "../fillHeight";
import { errorText, formatDateTime, loadErrorText, timeAgo } from "../format";
import {
  ANSWER_SET_STATUSES,
  folderName,
  labelOf,
  MATCH_STATUSES,
  PROCESSING_STATUSES,
  REPLY_KINDS,
  REPLY_SOURCES,
  ZOHO_STATUSES,
} from "../labels";
import { canBeMatched, inboxQuery, replyListQuery, toBeMatched } from "../queries/replies";
import type { InboxFolder, ReplyListItem, ReplySource } from "../types";
import { LIFT, TABLE_HEAD, TABLE_THEME } from "../surface";
import { useRefreshAll } from "../queryClient";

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

/** What came in: a form entry, or the kind of email. */
const typeOf = (row: ReplyListItem): string => FORM_TITLES[row.source] ?? labelOf(REPLY_KINDS, row.kind ?? "other").label;

const answersPage = (row: ReplyListItem) => `/onboarding/answer-sets/${row.answerSetId}?from=replies`;

/** The airport it belongs to; while that is not known, the airports the sender is a contact of. */
const AirportCell = ({ row }: { row: ReplyListItem }) => {
  if (row.airport) {
    return (
      <div>
        <div className="max-w-48 truncate font-medium text-slate-800">{row.airport.name}</div>
        <IcaoLink airport={row.airport} className="mt-1" />
      </div>
    );
  }
  if (!toBeMatched(row)) return <span className="text-slate-400">None</span>;
  if (row.possibleAirportCount === 0) {
    return (
      <div>
        <div className="text-slate-700">Not known</div>
        {canBeMatched(row) && (
          <div className="text-xs text-slate-500">
            {row.fromAddress ? "Sender is not a contact of any airport" : "No email address given"}
          </div>
        )}
      </div>
    );
  }
  const more = row.possibleAirportCount - row.possibleAirports.length;
  return (
    <div>
      <div className="text-slate-700">{row.possibleAirportCount === 1 ? "Probably" : `Could be any of these ${row.possibleAirportCount}`}</div>
      <div className="mt-1 flex max-w-60 flex-wrap items-center gap-1">
        {row.possibleAirports.map((airport) => (
          <IcaoLink key={airport.id} airport={airport} />
        ))}
        {more > 0 && <span className="text-xs text-slate-500">+{more} more</span>}
      </div>
    </div>
  );
};

/** Where its answers stand: their review status once there are answers, else why there are none yet. */
const AnswersCell = ({ row }: { row: ReplyListItem }) => {
  if (row.answerSetId) {
    return (
      <div>
        {row.replaced ? (
          <Tooltip title="The airport sent the form again; the newer entry is the one to review.">
            <Tag>Replaced</Tag>
          </Tooltip>
        ) : (
          row.answerSetStatus && <StatusTag list={ANSWER_SET_STATUSES} value={row.answerSetStatus} />
        )}
        <div className="mt-1 text-xs">
          <Link to={answersPage(row)} onClick={(event) => event.stopPropagation()}>
            View answers
          </Link>
        </div>
      </div>
    );
  }
  if (row.kind === "bounce" || row.kind === "forward_request" || row.kind === "auto_reply") {
    return <span className="text-slate-400">None in it</span>;
  }
  if (canBeMatched(row)) return <span className="text-slate-500">After matching</span>;
  if (row.processingStatus) return <StatusTag list={PROCESSING_STATUSES} value={row.processingStatus} />;
  return row.zohoStatus ? <StatusTag list={ZOHO_STATUSES} value={row.zohoStatus} /> : null;
};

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
  const list = useQuery(
    replyListQuery({
      matchStatus: statuses.join(","),
      source: sources.length ? sources.join(",") : undefined,
      sort: "-receivedAt",
      page,
      limit: PAGE_SIZE,
    }),
  );
  const inboxResult = useQuery(inboxQuery());
  const result = list.data;
  const inbox = inboxResult.data ?? [];
  const error = loadErrorText(list.error, inboxResult.error);
  const loading = list.isFetching || inboxResult.isFetching;
  const refresh = useRefreshAll();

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
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <EmailsSwitch current="received" />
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
        <div className="flex flex-wrap items-center gap-2 lg:justify-end lg:justify-self-end xl:flex-nowrap">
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
            <Button onClick={refresh} loading={loading}>
              Refresh
            </Button>
          )}
        </div>
      </div>
      {error && <Alert type="error" showIcon message={error} className="!mb-4" />}

      <div ref={tableCard} className={`overflow-hidden rounded-xl border border-brand-100 bg-white ${LIFT} ${TABLE_HEAD}`}>
        <ConfigProvider theme={TABLE_THEME}>
          <Table<ReplyListItem>
            rowKey="id"
            loading={loading}
            dataSource={result?.items ?? []}
            scroll={{ x: "max-content", y: tableHeight }}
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
                title: "From",
                key: "from",
                render: (_, row) =>
                  row.fromAddress ? (
                    <div className="max-w-60">
                      <div className="truncate font-medium text-slate-800">{row.fromName || row.fromAddress}</div>
                      {row.fromName && <div className="truncate text-xs text-slate-500">{row.fromAddress}</div>}
                    </div>
                  ) : (
                    <span className="text-slate-400">No email given</span>
                  ),
              },
              {
                title: "What came in",
                key: "message",
                render: (_, row) => (
                  <div className="max-w-lg">
                    <div className="flex flex-wrap items-center gap-x-3">
                      <span className="font-medium text-slate-800">{typeOf(row)}</span>
                      {row.attachmentCount > 0 && (
                        <span className="flex items-center gap-1 text-xs text-slate-500">
                          <Paperclip className="h-3 w-3" aria-hidden="true" />
                          {row.attachmentCount} file{row.attachmentCount === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                    {row.source === "email" && (
                      <div className="truncate text-xs text-slate-500" title={row.subject ?? undefined}>
                        {row.subject || "(no subject)"}
                      </div>
                    )}
                  </div>
                ),
              },
              { title: "Airport", key: "airport", render: (_, row) => <AirportCell row={row} /> },
              { title: "Answers", key: "answers", render: (_, row) => <AnswersCell row={row} /> },
              {
                title: "Received",
                dataIndex: "receivedAt",
                className: "whitespace-nowrap",
                render: (value: string) => (
                  <div>
                    <div>{timeAgo(value)}</div>
                    <div className="text-xs text-slate-500">{formatDateTime(value)}</div>
                  </div>
                ),
              },
              {
                title: "",
                key: "open",
                align: "right",
                render: (_, row) => {
                  const review = row.answerSetStatus === "needs_review";
                  const match = canBeMatched(row);
                  return (
                    <Button
                      size="small"
                      type={review || match ? "primary" : "default"}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (review) navigate(answersPage(row));
                        else openRow(row);
                      }}
                    >
                      {review ? "Review" : match ? "Match" : "Open"}
                    </Button>
                  );
                },
              },
            ]}
          />
        </ConfigProvider>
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
