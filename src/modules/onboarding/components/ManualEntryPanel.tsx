import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Button, Card, Collapse, Select, Spin, Tag, Tooltip } from "antd";
import { BellRing, CircleCheck, Clock, ExternalLink, Info, Mail, Send } from "lucide-react";
import pyservices from "../../../pyservices/client";
import { useCan } from "../access";
import { errorText, formatDate, formatDateTime, statusColor } from "../format";
import { CYCLE_PURPOSES, labelOf } from "../labels";
import { optionLabel, useMeta } from "../meta";
import { getRaw } from "../raw";
import type { Cycle, CycleDetail, EmailListItem, ManualEntryLink, Meta, ReplyDetail, ReplyListItem } from "../types";
import { FileTile } from "./FilePreview";

/** The link's expiry, in Asia/Kolkata ("6:51 pm"). */
const timeFormat = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", timeStyle: "short" });
/** The message the form's page posts to this page once the answers are saved (static/public/form.js). */
const SAVED_MESSAGE = "onboarding-manual-entry-saved";
/** The choice "not from an email": the form opens without a reply. */
const NO_REPLY = "none";
/** B90: the choice of the request awaiting the airport's answer (an airport has at most one open cycle). */
const REQUEST = "request";
type Choice = string | null; // a reply's id, NO_REPLY, REQUEST, or nothing chosen yet

/** Why an open reply's answers are still to be entered, by its processing status (§21b.1). */
const REPLY_STATES: Record<string, { label: string; color: string }> = {
  received: { label: "Not read yet", color: "default" },
  parsed: { label: "Nothing read from it", color: "orange" },
  failed: { label: "Reading failed", color: "red" },
  answer_set_created: { label: "Answers not confirmed", color: "blue" },
};

/** A choice as a selectable card (a toggle button for keyboards and screen readers). */
const ChoiceCard = ({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onSelect}
    className={`flex w-full items-start gap-3 rounded-lg px-4 py-3.5 text-left text-sm ring-1 transition-colors ${
      selected ? "bg-brand-50 ring-2 ring-brand-500" : "bg-white ring-slate-200 hover:bg-slate-50 hover:ring-brand-200"
    }`}
  >
    <span
      aria-hidden="true"
      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ring-1 ${
        selected ? "bg-brand-600 ring-brand-600" : "bg-white ring-slate-300"
      }`}
    >
      {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
    </span>
    <span className="min-w-0 flex-1">{children}</span>
  </button>
);

/** "Revalidation #2". */
const cycleName = (cycle: Cycle): string => `${labelOf(CYCLE_PURPOSES, cycle.purpose).label} #${cycle.cycleNumber}`;

const reminders = (cycle: Cycle): string =>
  cycle.remindersSent === 0
    ? "no reminder yet"
    : `${cycle.remindersSent} ${cycle.remindersSent === 1 ? "reminder" : "reminders"} (last ${formatDateTime(cycle.lastReminderAt)})`;

const replyLabel = (reply: ReplyListItem): string =>
  [formatDateTime(reply.receivedAt), reply.fromName || reply.fromAddress, reply.subject || "(no subject)"]
    .filter(Boolean)
    .join(" · ");

/** The chosen reply as loaded once: its details (§14.2) and its text (§14.3, recorded as viewed), or why not. */
interface LoadedReply {
  detail: ReplyDetail | null;
  text: string | null;
  error: string | null;
}

/** The email itself: who sent it and when, its subject, its text and its files (previewable, §13.2). */
const ReplyView = ({ reply, bankAllowed }: { reply: LoadedReply; bankAllowed: (questionKey: string | null) => boolean }) => {
  if (reply.error) return <Alert type="error" showIcon message={reply.error} />;
  if (!reply.detail) return <Spin className="!block py-6" />;
  const { detail } = reply;
  return (
    <div className="space-y-3 text-sm">
      <div className="grid gap-x-4 gap-y-1 sm:grid-cols-[6rem_minmax(0,1fr)]">
        <span className="text-slate-500">From</span>
        <span className="min-w-0 break-words">
          {detail.fromName && <span className="font-medium text-slate-800">{detail.fromName} </span>}
          <span className="text-slate-600">{detail.fromAddress}</span>
        </span>
        <span className="text-slate-500">Received</span>
        <span>{formatDateTime(detail.receivedAt)}</span>
        <span className="text-slate-500">Subject</span>
        <span className="min-w-0 break-words">{detail.subject || "(no subject)"}</span>
      </div>
      {reply.text === null ? (
        <Spin className="!block py-4" />
      ) : (
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 font-sans text-sm text-slate-700 ring-1 ring-slate-200">
          {reply.text.trim() || "(no text)"}
        </pre>
      )}
      {detail.attachments.length > 0 && (
        <div className="space-y-2">
          <span className="block text-slate-500">Files ({detail.attachments.length})</span>
          {detail.attachments.map((file) => (
            <FileTile key={file.id} file={file} allowed={bankAllowed(file.questionKey)} wide />
          ))}
        </div>
      )}
    </div>
  );
};

/** The cycle's emails (§9.5), newest first, loaded once. */
const useCycleEmails = (cycleId: string) => {
  const [emails, setEmails] = useState<EmailListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    pyservices
      .get<CycleDetail>(`/onboarding/cycles/${cycleId}`)
      .then(({ data }) => live && setEmails([...data.emails].reverse()))
      .catch((err) => live && setError(errorText(err)));
    return () => {
      live = false;
    };
  }, [cycleId]);
  return { emails, error };
};

/**
 * B90: the request the form answers, in the column right of the form (11rem wide): its name and status, when it was
 * sent, its reminders, a link to the request email (a new tab: leaving would lose the form) and that saving closes it.
 * The column is as tall as the form's frame, so the card takes what is left and scrolls inside when that is short.
 */
const SideRequestCard = ({ cycle }: { cycle: Cycle }) => {
  const { emails, error } = useCycleEmails(cycle.id);
  const request = emails?.find((email) => email.kind === "request") ?? null;
  const steps = [
    {
      icon: <Send size={12} aria-hidden="true" />,
      label: "Request sent",
      value: formatDate(request?.sentAt ?? cycle.startedAt),
    },
    {
      icon: <BellRing size={12} aria-hidden="true" />,
      label: "Reminders",
      value:
        cycle.remindersSent === 0
          ? "None yet"
          : `${cycle.remindersSent} · last ${formatDate(cycle.lastReminderAt)}`,
    },
  ];
  return (
    <section
      aria-label="The request these answers are for"
      className="flex min-h-0 flex-col overflow-y-auto rounded-xl border border-slate-200 bg-white text-sm shadow-sm"
    >
      {/* who is being answered: an accent header */}
      <div className="shrink-0 border-b border-brand-100 bg-gradient-to-br from-brand-50 to-white px-3 py-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-brand-600">Answering</div>
        <div className="mt-0.5 text-base font-semibold leading-tight text-slate-900">{cycleName(cycle)}</div>
        <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-white px-2 py-0.5 text-xs font-medium text-brand-700 ring-1 ring-brand-200">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-400 opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-brand-500" />
          </span>
          Awaiting answer
        </div>
      </div>
      {/* what happened so far: a small timeline */}
      <div className="shrink-0">
        <ol className="relative space-y-3 px-3 py-3 before:absolute before:bottom-6 before:left-[1.4rem] before:top-6 before:w-px before:bg-slate-200">
          {steps.map((step) => (
            <li key={step.label} className="relative flex items-start gap-2.5">
              <span className="z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-slate-500 ring-1 ring-slate-200">
                {step.icon}
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] uppercase tracking-wide text-slate-400">{step.label}</span>
                <span className="block font-medium leading-snug text-slate-800">{step.value}</span>
              </span>
            </li>
          ))}
        </ol>
        {error && <Alert type="error" showIcon className="!mx-3 !mb-3" message={error} />}
      </div>
      <div className="shrink-0 space-y-2 border-t border-slate-100 bg-slate-50/60 px-3 py-3">
        {request && (
          <a
            href={`/onboarding/emails/${request.id}`}
            target="_blank"
            rel="noreferrer"
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-white py-1.5 text-sm font-medium !text-slate-700 ring-1 ring-slate-200 transition hover:!text-brand-600 hover:ring-brand-300"
          >
            <Mail size={14} aria-hidden="true" />
            Open email
            <ExternalLink size={12} className="text-slate-400" aria-label="the request email, in a new tab" />
          </a>
        )}
        <div className="flex items-start gap-1.5 text-xs leading-snug text-slate-500">
          <CircleCheck size={13} className="mt-px shrink-0 text-emerald-500" aria-hidden="true" />
          Saving the form closes this request.
        </div>
      </div>
    </section>
  );
};

/**
 * B90: the request awaiting the airport's answer: when it started, its reminders and the emails sent for it (§9.5),
 * newest first, each opening its email page in a new tab (leaving would lose the choice).
 */
const RequestView = ({ cycle, meta }: { cycle: Cycle; meta: Meta | null }) => {
  const { emails, error } = useCycleEmails(cycle.id);

  const facts = [
    { label: "Started", value: formatDateTime(cycle.startedAt) },
    { label: "Reminders", value: cycle.remindersSent === 0 ? "None yet" : reminders(cycle) },
    { label: "Emails sent", value: emails === null ? "…" : String(emails.length) },
  ];
  return (
    <div className="space-y-4 text-sm">
      <dl className="grid gap-3 sm:grid-cols-3">
        {facts.map((fact) => (
          <div key={fact.label} className="rounded-lg bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70">
            <dt className="text-xs text-slate-500">{fact.label}</dt>
            <dd className="mt-0.5 font-medium text-slate-800">{fact.value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex items-start gap-2.5 rounded-lg bg-brand-50 px-3 py-2.5 text-brand-900 ring-1 ring-brand-100">
        <Info size={16} className="mt-0.5 shrink-0 text-brand-500" aria-hidden="true" />
        <span>
          No answer has come in for it by email, the hosted form or Zoho. Saving links the answers to this request and
          closes it.
        </span>
      </div>
      {error && <Alert type="error" showIcon message={error} />}
      {!error && emails === null && <Spin className="!block py-4" />}
      {emails && emails.length > 0 && (
        <div>
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Emails sent for it</div>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg bg-white ring-1 ring-slate-200">
            {emails.map((email) => (
              <li key={email.id}>
                <a
                  href={`/onboarding/emails/${email.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-center gap-3 px-3 py-2.5 !text-inherit transition-colors hover:bg-slate-50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                    <Mail size={15} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-medium text-slate-800">
                        {optionLabel(meta?.emailKinds, email.kind)}
                        {email.sequenceInCycle !== null && ` ${email.sequenceInCycle}`}
                      </span>
                      <Tag className="!m-0" color={statusColor(email.status)}>
                        {optionLabel(meta?.emailStatuses, email.status)}
                      </Tag>
                      <span className="text-xs text-slate-500">{formatDateTime(email.sentAt)}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-slate-600 group-hover:text-brand-600">
                      {email.subject || "(no subject)"}
                    </span>
                  </span>
                  <ExternalLink size={14} className="shrink-0 text-slate-300 group-hover:text-brand-500" aria-label="Opens in a new tab" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

/**
 * B89: entering an airport's answers by hand (PRD API §21b), in the airport page's main column. First where the
 * answers are from: the request awaiting the airport's answer (B90: answered outside email and the forms; it closes on
 * save), or one of the airport's replies whose answers are still to be entered (§21b.1; the list is greyed out when
 * there is neither), shown in full once chosen so the person can be sure it is the right one, or "not from an email"
 * (the request then stays open); a choice is required.
 * Then the hosted form itself in a frame
 * (§21b.2) through a single-use link, with the email folded above it. The frame scrolls inside, so the form's own Save
 * bar stays on screen. Once saved and confirmed, the form posts the new answer set's id, checked against the link's
 * origin and this frame.
 */
const ManualEntryPanel = ({
  airport,
  onClose,
  onSaved,
}: {
  airport: { id: string; icaoCode: string; name: string };
  /** `formOpen`: the form was open, so leaving loses what was typed in it. */
  onClose: (formOpen: boolean) => void;
  onSaved: (answerSetId: string) => void;
}) => {
  const can = useCan();
  const { meta } = useMeta();
  const [replies, setReplies] = useState<ReplyListItem[] | null>(null);
  const [cycle, setCycle] = useState<Cycle | null>(null);
  const [repliesError, setRepliesError] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice>(null);
  const replyId = choice && choice !== NO_REPLY && choice !== REQUEST ? choice : null;
  const cycleId = choice === REQUEST && cycle ? cycle.id : null;
  const [reply, setReply] = useState<LoadedReply | null>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [link, setLink] = useState<ManualEntryLink | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [frameHeight, setFrameHeight] = useState<number | null>(null);

  // The frame fills the window exactly: from where it starts on the page to the bottom, less what the page has below
  // it (its padding), so the page itself does not scroll and the form's own Save bar is always on screen.
  useEffect(() => {
    if (!link) return;
    const fit = () => {
      const element = frame.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      // from <main> (as tall as its content), not the document (at least the window's height, which would count an
      // empty space below the frame as content)
      const main = element.closest("main");
      const below = main
        ? main.getBoundingClientRect().bottom - rect.bottom
        : document.documentElement.scrollHeight - (rect.bottom + window.scrollY);
      setFrameHeight(Math.max(window.innerHeight - top - below, 400));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [link]);

  useEffect(() => {
    let live = true;
    pyservices
      .get<{ items: ReplyListItem[]; awaitingCycle: Cycle | null }>(
        `/onboarding/airports/${airport.id}/manual-entry/replies`,
      )
      .then(({ data }) => {
        if (!live) return;
        setReplies(data.items);
        setCycle(data.awaitingCycle);
      })
      .catch((err) => live && setRepliesError(errorText(err)));
    return () => {
      live = false;
    };
  }, [airport.id]);

  // The chosen reply, loaded once (its text view is recorded in the history, as on the reply page).
  useEffect(() => {
    setReply(replyId ? { detail: null, text: null, error: null } : null);
    if (!replyId) return;
    let live = true;
    const base = `/onboarding/replies/${replyId}`;
    Promise.all([pyservices.get<ReplyDetail>(base), getRaw<string>(`${base}/body`, "text", { format: "text" })])
      .then(([detail, body]) => live && setReply({ detail: detail.data, text: body.data, error: null }))
      .catch((err) => live && setReply({ detail: null, text: null, error: errorText(err) }));
    return () => {
      live = false;
    };
  }, [replyId]);

  useEffect(() => {
    if (!link) return;
    const origin = new URL(link.url).origin;
    const listen = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      const data = event.data as { type?: unknown; answerSetId?: unknown } | null;
      if (data?.type === SAVED_MESSAGE && typeof data.answerSetId === "string") onSaved(data.answerSetId);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, [link, onSaved]);

  const open = async () => {
    setOpening(true);
    setOpenError(null);
    try {
      const { data } = await pyservices.post<ManualEntryLink>(`/onboarding/airports/${airport.id}/manual-entry`, {
        inboundEmailId: replyId,
        cycleId,
      });
      setLink(data);
    } catch (err) {
      setOpenError(errorText(err));
    } finally {
      setOpening(false);
    }
  };

  // §13.2: a bank question's file needs bank.reveal.
  const bankAllowed = (questionKey: string | null) =>
    can("bank.reveal") || !meta?.questions.find((question) => question.key === questionKey)?.bankPurpose;
  const chosen = replies?.find((item) => item.id === replyId) ?? null;
  const empty = replies !== null && replies.length === 0 && !cycle;

  if (link) {
    const leaveButtons = (block: boolean) => (
      <>
        <Button block={block} onClick={() => setLink(null)}>
          Choose again
        </Button>
        <Button block={block} onClick={() => onClose(true)}>
          Back to the airport
        </Button>
      </>
    );
    // Wide screens: the form takes the height, and what this entry is (and the ways out) sits in a column on its right.
    return (
      <div
        // !mb-0: the page's space-y would add a gap below it for the sections hidden after it
        className="grid gap-3 !mb-0 lg:grid-cols-[minmax(0,1fr)_11rem]"
      >
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
            <div className="min-w-0 text-sm text-slate-600">
              <span className="font-medium text-slate-800">Entering answers for {airport.icaoCode}</span>
              <span className="block text-xs text-slate-500">
                The form is open until {formatDateTime(link.expiresAt)}; what you type is not kept if you leave it.
              </span>
            </div>
            <div className="flex gap-2">{leaveButtons(false)}</div>
          </div>
          {cycleId && cycle && (
            <Collapse
              rootClassName="lg:!hidden"
              bordered={false}
              expandIconPosition="end"
              className="overflow-hidden rounded-xl !bg-white shadow-sm ring-1 ring-slate-200 [&_.ant-collapse-content-box]:!px-4 [&_.ant-collapse-content-box]:!pb-4 [&_.ant-collapse-content]:border-t [&_.ant-collapse-content]:border-slate-100 [&_.ant-collapse-header]:!items-center [&_.ant-collapse-header]:!px-4 [&_.ant-collapse-header]:!py-3"
              items={[
                {
                  key: "request",
                  label: (
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                        <Send size={16} aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs text-slate-500">Answers for the request</span>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-medium text-slate-800">{cycleName(cycle)}</span>
                          <Tag className="!m-0" color="blue">
                            Awaiting answer
                          </Tag>
                          <span className="text-xs text-slate-500">started {formatDateTime(cycle.startedAt)}</span>
                        </span>
                      </span>
                    </span>
                  ),
                  children: <RequestView cycle={cycle} meta={meta} />,
                },
              ]}
            />
          )}
          {chosen && reply && (
            <Collapse
              size="small"
              className="bg-white"
              items={[
                {
                  key: "reply",
                  label: <span className="block truncate">The reply: {replyLabel(chosen)}</span>,
                  children: <ReplyView reply={reply} bankAllowed={bankAllowed} />,
                },
              ]}
            />
          )}
          <iframe
            ref={frame}
            src={link.url}
            title={`Answers for ${airport.name}`}
            referrerPolicy="no-referrer"
            style={frameHeight !== null ? { height: frameHeight } : undefined}
            className="block h-[calc(100vh-11rem)] w-full rounded-xl border border-slate-200 bg-[#e9eff8]"
          />
        </div>
        {/* As tall as the frame: the request card below takes what is left and scrolls inside when short */}
        <aside className="relative hidden lg:block" aria-label="This entry">
          <div className="absolute inset-0 flex flex-col gap-3">
            <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-brand-600">Manual entry</div>
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500" title="What you type is lost if you leave">
                <Clock size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
                Open till {timeFormat.format(new Date(link.expiresAt))}
              </div>
              <div className="mt-3 space-y-2">{leaveButtons(true)}</div>
            </div>
            {cycleId && cycle && <SideRequestCard cycle={cycle} />}
          </div>
        </aside>
      </div>
    );
  }

  const choose = (value: Choice) => {
    setChoice(value);
    setOpenError(null);
  };

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-1.5">
          Manual Entry
          <Tooltip
            title={`Type in the answers ${airport.icaoCode} sent by email or gave another way. Saving makes them the airport's current answers, recorded as you.`}
          >
            <Info size={14} className="text-slate-400" aria-label="About manual entry" />
          </Tooltip>
        </span>
      }
    >
      {repliesError && <Alert type="warning" showIcon className="!mb-3" message={repliesError} />}
      <label className="block text-sm">
        <span className="mb-2 block text-[15px] font-medium text-slate-800">Where are the answers from?</span>
        <Select
          allowClear
          size="large"
          className="!block w-full"
          placeholder={
            empty
              ? `No reply from ${airport.icaoCode} or request is waiting to be entered`
              : cycle
                ? "Choose the request or the airport's reply"
                : "Choose the airport's reply"
          }
          loading={replies === null && !repliesError}
          disabled={!replies || empty}
          value={choice !== NO_REPLY ? (choice ?? undefined) : undefined}
          onChange={(value: string | undefined) => choose(value ?? null)}
          options={[
            ...(cycle
              ? [
                  {
                    label: "Awaiting the airport's answer",
                    options: [{ value: REQUEST, label: `${cycleName(cycle)} · started ${formatDateTime(cycle.startedAt)}` }],
                  },
                ]
              : []),
            ...(replies && replies.length > 0
              ? [
                  {
                    label: "Replies",
                    options: replies.map((item) => ({ value: item.id, label: replyLabel(item) })),
                  },
                ]
              : []),
          ]}
          optionRender={(option) => {
            if (option.value === REQUEST && cycle) {
              return (
                <span className="block py-0.5">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium text-slate-800">{cycleName(cycle)}</span>
                    <span className="text-xs text-slate-500">started {formatDateTime(cycle.startedAt)}</span>
                    <Tag className="!m-0" color="blue">
                      Awaiting answer
                    </Tag>
                  </span>
                  <span className="block truncate text-slate-600">
                    No answer by email, the hosted form or Zoho; {reminders(cycle)}
                  </span>
                </span>
              );
            }
            const item = replies?.find((candidate) => candidate.id === option.value);
            if (!item) return option.label;
            const state = item.processingStatus ? REPLY_STATES[item.processingStatus] : undefined;
            return (
              <span className="block py-0.5">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium text-slate-800">{item.fromName || item.fromAddress}</span>
                  <span className="text-xs text-slate-500">{formatDateTime(item.receivedAt)}</span>
                  {state && (
                    <Tag className="!m-0" color={state.color}>
                      {state.label}
                    </Tag>
                  )}
                  {item.attachmentCount > 0 && (
                    <span className="text-xs text-slate-500">
                      {item.attachmentCount} {item.attachmentCount === 1 ? "file" : "files"}
                    </span>
                  )}
                </span>
                <span className="block truncate text-slate-600">{item.subject || "(no subject)"}</span>
              </span>
            );
          }}
        />
        <span className="mt-1.5 block text-xs text-slate-500">
          {airport.icaoCode}&apos;s request still awaiting an answer, and its replies whose answers have not been confirmed
          yet.
        </span>
      </label>
      {/* "or": the reply and "not from an email" are two ways to answer the one question */}
      <div className="my-4 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400" aria-hidden="true">
        <span className="h-px flex-1 bg-slate-200" />
        or
        <span className="h-px flex-1 bg-slate-200" />
      </div>
      <div>
        <ChoiceCard selected={choice === NO_REPLY} onSelect={() => choose(choice === NO_REPLY ? null : NO_REPLY)}>
          <span className="font-medium text-slate-800">Not from an email</span>
          <span className="mt-0.5 block text-slate-600">
            A phone call, a letter or a meeting: no reply is linked.
            {cycle && ` ${cycleName(cycle)} stays open and its reminders go on.`}
          </span>
        </ChoiceCard>
      </div>
      {cycleId && cycle && (
        <div className="mt-4">
          <div className="mb-2 text-sm text-slate-500">Check that this is the right request before opening the form.</div>
          <div className="rounded-lg p-3 ring-1 ring-slate-200">
            <RequestView cycle={cycle} meta={meta} />
          </div>
        </div>
      )}
      {reply && (
        <div className="mt-4">
          <div className="mb-2 text-sm text-slate-500">Check that this is the right email before opening the form.</div>
          <div className="rounded-lg p-3 ring-1 ring-slate-200">
            <ReplyView reply={reply} bankAllowed={bankAllowed} />
          </div>
        </div>
      )}
      {openError && <Alert type="error" showIcon className="!mt-4" message={openError} />}
      <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button onClick={() => onClose(false)}>Cancel</Button>
        <Button type="primary" loading={opening} disabled={choice === null || !!reply?.error} onClick={open}>
          {replyId ? "Open the form with this reply" : cycleId ? "Open the form for this request" : "Open the form"}
        </Button>
      </div>
    </Card>
  );
};

export default ManualEntryPanel;
