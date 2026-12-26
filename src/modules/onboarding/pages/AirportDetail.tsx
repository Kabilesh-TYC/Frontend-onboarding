import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Alert, Button, Card, Dropdown, Input, Modal, Select, Space, Spin, Table, Tag, Tooltip, type MenuProps } from "antd";
import toast from "react-hot-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import pyservices from "../../../pyservices/client";
import { useCan } from "../access";
import Breadcrumbs from "../components/Breadcrumbs";
import PillNav from "../components/PillNav";
import ActionModal from "../components/ActionModal";
import BounceReason from "../components/BounceReason";
import ContactHistory from "../components/ContactHistory";
import ManualEntryPanel from "../components/ManualEntryPanel";
import AirportInfoCard from "../components/AirportInfoCard";
import type { AirportCreatedState } from "../components/AirportCreateModal";
import AirportStatusBar from "../components/AirportStatusBar";
import AirportDetailsCard from "../components/AirportDetailsCard";
import AirportEditModal from "../components/AirportEditModal";
import MailingCard from "../components/MailingCard";
import CycleEmails from "../components/CycleEmails";
import RecipientFormModal from "../components/RecipientFormModal";
import VendorsCard from "../components/VendorsCard";
import StatusTag from "../components/StatusTag";
import Surface from "../components/Surface";
import { CARD_TOP_EDGE, CYCLE_COLUMN_WIDTHS } from "../surface";
import { errorBody, errorText, formatDateTime, isStale, STALE_FORM_MESSAGE, loadErrorText } from "../format";
import {
  CYCLE_PURPOSES,
  CYCLE_STATUSES,
  labelOf,
} from "../labels";
import { optionLabel, useMeta } from "../meta";
import {
  airportAnswerSetsQuery,
  airportAnswersQuery,
  airportCyclesQuery,
  airportKeys,
  airportQuery,
  airportRecipientsQuery,
  airportVendorsQuery,
} from "../queries/airports";
import type {
  Airport,
  Cycle,
  CycleStartBody,
  CycleStarted,
  DoNotContactBody,
  MailRoleChangeBody,
  MailingUpdateBody,
  ReasonAndVersionBody,
  Recipient,
  RecipientCreated,
} from "../types";
import { useRefreshAll } from "../queryClient";

type Action = "pause" | "resume" | "reminder";

const ACTION_TITLES: Record<Action, string> = {
  pause: "Pause emails",
  resume: "Resume emails",
  reminder: "Send reminder",
};

/** A recipient action waiting for its modal (§8.3–§8.7); "add" is §8.2. */
type RecipientAction =
  | { kind: "add" }
  | { kind: "edit" | "role" | "contact" | "bounce" | "delete"; recipient: Recipient };

/** The airport-level actions of B50: §7.6 delete, §7.7 restore, §9.6 start a cycle now. */
type AirportAction = "delete" | "restore" | "start";

const SHORT_REASON_MAX = 255; // do-not-contact, restore and cycle-cancel reasons (§3.1)

const STALE_AIRPORT = "Someone else changed this airport; the page was reloaded. Check it and try again.";

// §7.6, §7.7, §9.6 and §9.7 409 codes as plain messages.
const DELETE_ERRORS: Record<string, string> = {
  email_sending: "An email of this airport is being sent right now. Try again in a minute.",
  stale: STALE_AIRPORT,
  wrong_state: "The airport is already deleted.",
};
const RESTORE_ERRORS: Record<string, string> = {
  stale: STALE_AIRPORT,
  wrong_state: "The airport is not deleted.",
};
const START_ERRORS: Record<string, string> = {
  not_mailable: "The airport is inactive or can't be emailed.",
  cycle_open: "A request to this airport is already open.",
  paused: "Emails to this airport are paused. Resume them first.",
  no_to_recipient: "The airport has no working email address. Add one under Contacts first.",
  mailing_disabled: "Sending is switched off in Settings.",
  daily_limit: "Today's sending limit would be passed. Try again tomorrow.",
};
/** After an email is queued here, how often and for how long the airport is read again until the worker has sent it. */
const SEND_CHECK_MS = 5_000;
const SEND_WAIT_MS = 120_000;

/** The 409 codes of §9.8 send-reminder in plain words (mailing.py `send_reminder`). */
const REMINDER_ERRORS: Record<string, string> = {
  mailing_disabled: "Sending is switched off in Settings.",
  paused: "Emails to this airport are paused. Resume them first.",
  no_open_cycle: "There is no request waiting for an answer, so there is nothing to remind about.",
  already_queued: "An email for this request is already waiting to go out.",
  no_to_recipient: "No working To address: the last one bounced or was removed. Fix it under Contacts first.",
  daily_limit: "Today's sending limit would be passed. Try again tomorrow.",
  company_details_missing: "SimplyFly's company details are missing in Settings, so the email can't be built.",
};
const CANCEL_ERRORS: Record<string, string> = {
  wrong_state: "This request is no longer waiting for an answer.",
  email_sending: "An email of this request is being sent right now. Try again in a minute.",
  stale: "Someone else changed this request; the page was reloaded. Try again.",
};

/** The page's tabs, kept in the URL (`?tab=`), so links can open one and Back returns to it. */
type Tab = "answers" | "emails" | "contacts" | "details";
const TABS: { value: Tab; label: string }[] = [
  { value: "answers", label: "Answers" },
  { value: "emails", label: "Emails" },
  { value: "contacts", label: "Contacts" },
  { value: "details", label: "Details" },
];

/**
 * PRD API §7.3, §8.1, §9.1, §9.5, §11.8 (read-only) plus §9.3 pause, §9.4 resume and §9.8 send reminder, and the
 * airport editing of B46: §7.5 the airport, §8.2–§8.7 its recipients, §9.2 its mailing. B50: §7.6 delete and
 * §7.7 restore (`records.delete`), §9.6 start a cycle and §9.7 cancel one (`airport_mailing.edit`), and each cycle's
 * emails (GET /cycles/{id}). A deleted airport shows a banner and no write button except Restore. B123 (amends B68): the
 * airport's status with its next step at the top, then four tabs: Answers (the current confirmed ones, bank values
 * masked), Emails, Contacts (who we email, and SimplyFly's vendors) and Details.
 */
const AirportDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const can = useCan();
  const { meta, metaError } = useMeta();
  const location = useLocation();
  const [createdNote, setCreatedNote] = useState(
    () => (location.state as AirportCreatedState | null)?.created === true
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.find((item) => item.value === searchParams.get("tab"))?.value ?? "answers";
  const chooseTab = (next: Tab) => setSearchParams({ tab: next }, { replace: true });
  const queryClient = useQueryClient();
  const airportId = id ?? "";
  // The airport and its parts, each its own cached query (queries/airports.ts). The answers and the vendors have their
  // own errors, so the rest of the page still shows when one of them fails.
  // An email was just queued here: the last send before it, until a newer one shows that the worker has sent it.
  const [sendWait, setSendWait] = useState<{ airportId: string; lastSentAt: string | null } | null>(null);
  const awaitingSend = (data: Airport | undefined) =>
    sendWait !== null && data?.id === sendWait.airportId && data.mailing.lastSentAt === sendWait.lastSentAt;
  const airportResult = useQuery({
    ...airportQuery(airportId),
    enabled: Boolean(id),
    refetchInterval: (query) => (awaitingSend(query.state.data) ? SEND_CHECK_MS : false),
  });
  const sending = awaitingSend(airportResult.data);
  const recipientsResult = useQuery({ ...airportRecipientsQuery(airportId), enabled: Boolean(id) });
  const cyclesResult = useQuery({ ...airportCyclesQuery(airportId), enabled: Boolean(id) });
  const answerSetsResult = useQuery({ ...airportAnswerSetsQuery(airportId), enabled: Boolean(id) });
  const airport = airportResult.data ?? null;
  const answersResult = useQuery({ ...airportAnswersQuery(airportId), enabled: Boolean(airport?.currentAnswerSet) });
  const vendorsResult = useQuery({ ...airportVendorsQuery(airportId), enabled: Boolean(id) }); // B107
  const recipients = recipientsResult.data ?? [];
  const cycles = cyclesResult.data ?? [];
  const answerSets = answerSetsResult.data ?? [];
  const currentAnswers = airport?.currentAnswerSet ? (answersResult.data ?? null) : null;
  const answersError = airport?.currentAnswerSet ? loadErrorText(answersResult.error) : null;
  const vendors = vendorsResult.data ?? [];
  const vendorsError = loadErrorText(vendorsResult.error);
  const error = loadErrorText(airportResult.error, recipientsResult.error, cyclesResult.error, answerSetsResult.error);

  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [editing, setEditing] = useState<"airport" | null>(null);
  const [recipientAction, setRecipientAction] = useState<RecipientAction | null>(null);
  const [mailRole, setMailRole] = useState<Recipient["mailRole"]>("to");
  const [notice, setNotice] = useState<string | null>(null); // the §8.2 warning
  const [airportAction, setAirportAction] = useState<AirportAction | null>(null);
  const [cancelCycleId, setCancelCycleId] = useState<string | null>(null);
  const [contactHistoryOpen, setContactHistoryOpen] = useState(false);
  const [autoMailing, setAutoMailing] = useState<boolean | null>(null); // the switch while its save runs
  const [confirmAutoMailing, setConfirmAutoMailing] = useState<boolean | null>(null); // asked before saving
  // The cycles whose emails are shown, and those opened at least once (their emails stay loaded while folded away).
  const [openCycles, setOpenCycles] = useState<Set<string>>(new Set());
  const [loadedCycles, setLoadedCycles] = useState<Set<string>>(new Set());
  const [entering, setEntering] = useState(false); // B89: the main column shows the answers form
  // Modal.confirm (static) does not render under React 19; the hook's holder does.
  const [modal, modalHolder] = Modal.useModal();

  const refresh = useRefreshAll();

  // Gives up after SEND_WAIT_MS (the worker may be off). When the wait ends, the airport's other parts are read again.
  useEffect(() => {
    if (!sending) return;
    const timer = setTimeout(() => setSendWait(null), SEND_WAIT_MS);
    return () => {
      clearTimeout(timer);
      void queryClient.invalidateQueries({ queryKey: airportKeys.detail(airportId) });
    };
  }, [sending, airportId, queryClient]);

  const openAction = (next: Action) => {
    setAction(next);
    setReason("");
    setUntil("");
    setActionError(null);
  };

  const submitAction = async () => {
    if (!airport || !action) return;
    const base = `/onboarding/airports/${airport.id}`;
    const trimmed = reason.trim() || undefined;
    setSubmitting(true);
    setActionError(null);
    try {
      if (action === "pause") {
        await pyservices.post(`${base}/mailing/pause`, {
          until: until || null,
          reason: trimmed,
          lockVersion: airport.mailing.lockVersion,
        });
        toast.success("Emails paused.");
      } else if (action === "resume") {
        await pyservices.post(`${base}/mailing/resume`, { lockVersion: airport.mailing.lockVersion, reason: trimmed });
        toast.success("Emails resumed.");
      } else {
        await pyservices.post(`${base}/send-reminder`, { reason: trimmed });
        setSendWait({ airportId: airport.id, lastSentAt: airport.mailing.lastSentAt });
        toast.success("Reminder queued.");
      }
      setAction(null);
      await refresh();
    } catch (err) {
      const code = errorBody(err)?.code;
      setActionError((action === "reminder" && code && REMINDER_ERRORS[code]) || errorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  const openRecipient = (next: RecipientAction) => {
    if (next.kind === "role") setMailRole(next.recipient.mailRole);
    setRecipientAction(next);
  };

  const recipientAdded = (created: RecipientCreated) => {
    const icaoCodes = (created.warnings ?? [])
      .filter((warning) => warning.code === "email_used_by_other_airport")
      .flatMap((warning) => warning.icaoCodes);
    setNotice(icaoCodes.length ? `Contact added. The address is also a contact of ${icaoCodes.join(", ")}.` : null);
    toast.success("Contact added.");
  };

  /** §8.4–§8.7 with the recipient's own lockVersion; the airport and its recipients are reloaded afterwards (§8.8). */
  const submitRecipient = async (reason: string) => {
    if (!recipientAction || recipientAction.kind === "add" || recipientAction.kind === "edit") return;
    const { kind, recipient } = recipientAction;
    const base = `/onboarding/recipients/${recipient.id}`;
    try {
      if (kind === "role") {
        const body: MailRoleChangeBody = { mailRole, lockVersion: recipient.lockVersion, reason: reason || null };
        await pyservices.post(`${base}/mail-role`, body);
        toast.success("Saved.");
      } else if (kind === "contact") {
        const body: DoNotContactBody = {
          doNotContact: !recipient.doNotContact,
          reason: reason || null,
          lockVersion: recipient.lockVersion,
        };
        await pyservices.post(`${base}/do-not-contact`, body);
        toast.success(recipient.doNotContact ? "This contact may be emailed again." : "Marked do not contact.");
      } else {
        const body: ReasonAndVersionBody = { reason, lockVersion: recipient.lockVersion };
        await pyservices.post(`${base}/${kind === "bounce" ? "clear-bounce" : "delete"}`, body);
        toast.success(kind === "bounce" ? "Bounce cleared." : "Contact deleted.");
      }
    } finally {
      await refresh();
    }
  };

  /** §7.6 / §7.7 with the airport's lockVersion, §9.6 with the reason only (202); the page reloads afterwards. */
  const submitAirportAction = async (reason: string) => {
    if (!airport || !airportAction) return;
    const base = `/onboarding/airports/${airport.id}`;
    try {
      if (airportAction === "start") {
        const body: CycleStartBody = { reason };
        await pyservices.post<CycleStarted>(`${base}/cycles`, body);
        setSendWait({ airportId: airport.id, lastSentAt: airport.mailing.lastSentAt });
        toast.success("The request goes out in a minute or two.");
      } else {
        const body: ReasonAndVersionBody = { reason, lockVersion: airport.lockVersion };
        await pyservices.post<Airport>(`${base}/${airportAction}`, body);
        toast.success(
          airportAction === "delete" ? "Airport deleted." : "Airport restored. Its emails are paused until resumed."
        );
      }
    } finally {
      await refresh();
    }
  };

  /** §9.7 with the cycle's current lockVersion (read at submit time, so a retry after a reload uses the new one). */
  const cancelCycle = async (reason: string) => {
    const cycle = cycles.find((item) => item.id === cancelCycleId);
    if (!cycle) return;
    const body: ReasonAndVersionBody = { reason, lockVersion: cycle.lockVersion };
    try {
      await pyservices.post<Cycle>(`/onboarding/cycles/${cycle.id}/cancel`, body);
      toast.success("Request cancelled.");
    } finally {
      await refresh();
    }
  };

  const mailing = airport?.mailing;
  const live = !!airport && !airport.deletedAt; // writes on a deleted airport answer 404 for everyone (§7.3)
  const canEditAirport = live && can("airports.edit");
  const canMailing = can("airport_mailing.edit");
  const canEditMailing = live && canMailing;
  const canDelete = can("records.delete");
  const canDeleteRecipient = live && canDelete;
  // An "answer received" cycle is still open (OPEN_CYCLE_STATUSES); §9.6 answers 409 cycle_open for both.
  const canStartCycle =
    canEditMailing && !cycles.some((cycle) => cycle.status === "awaiting_answer" || cycle.status === "answer_received");

  const recipientMenu = (row: Recipient): MenuProps["items"] => [
    ...(canEditMailing
      ? [
          { key: "role", label: "Change To or CC", disabled: !meta },
          { key: "contact", label: row.doNotContact ? "Allow contact" : "Do not contact" },
          ...(row.bounce.bouncedAt ? [{ key: "bounce", label: "Clear bounce" }] : []),
        ]
      : []),
    ...(canDeleteRecipient ? [{ type: "divider" as const }, { key: "delete", label: "Delete", danger: true }] : []),
  ];

  const waitingSet = answerSets[0]?.status === "needs_review" ? answerSets[0] : null; // the list is newest first

  const deletedBy = airport?.deletedBy ? (airport.deletedBy.name ?? airport.deletedBy.userId) : "the system";

  /**
   * §9.2 PATCH /airports/{id}/mailing with only `autoMailingEnabled` and the optional reason, after the switch's
   * confirmation; the switch shows the new state while it saves.
   */
  const saveAutoMailing = async (enabled: boolean, reason: string) => {
    if (!airport) return;
    setAutoMailing(enabled);
    try {
      await pyservices.patch(`/onboarding/airports/${airport.id}/mailing`, {
        lockVersion: airport.mailing.lockVersion,
        autoMailingEnabled: enabled,
        ...(reason ? { reason } : {}),
      });
      toast.success(enabled ? "Automatic emails switched on." : "Automatic emails switched off.");
    } catch (err) {
      toast.error(isStale(err) ? STALE_FORM_MESSAGE : errorText(err));
    } finally {
      await refresh();
      setAutoMailing(null);
    }
  };

  /**
   * §9.2 PATCH /airports/{id}/mailing with what changed and the optional reason, from the Mailing card's popups. A stale
   * mailing closes the popup with a message; the page reloads either way.
   */
  const saveMailing = async (
    change: Omit<MailingUpdateBody, "lockVersion" | "reason">,
    reason: string,
    lockVersion: number,
    saved: string,
  ) => {
    if (!airport) return;
    try {
      await pyservices.patch(`/onboarding/airports/${airport.id}/mailing`, {
        lockVersion,
        ...change,
        ...(reason ? { reason } : {}),
      });
      toast.success(saved);
    } catch (err) {
      if (!isStale(err)) throw err;
      toast.error(STALE_FORM_MESSAGE);
    } finally {
      await refresh();
    }
  };

  const toggleCycle = (cycleId: string) => {
    setLoadedCycles((loaded) => (loaded.has(cycleId) ? loaded : new Set(loaded).add(cycleId)));
    setOpenCycles((open) => {
      const next = new Set(open);
      if (!next.delete(cycleId)) next.add(cycleId);
      return next;
    });
  };

  const canEnterAnswers = live && can("answers.review");
  /** B89: leaving the form loses what was typed in it, so it asks first. */
  const leaveForm = (then: () => void) => {
    let left = false;
    modal.confirm({
      title: "Leave the form?",
      content: "What you typed in it is not saved.",
      okText: "Leave",
      cancelText: "Stay",
      onOk: () => {
        left = true;
        setEntering(false);
      },
      // After the dialog has closed: while open it locks the page's scrolling.
      afterClose: () => {
        if (left) then();
      },
    });
  };

  const enterAnswers = () => {
    setEntering(true);
    window.scrollTo({ top: 0 });
  };

  const answersSaved = (answerSetId: string) => {
    toast.success("Answers saved and confirmed.");
    navigate(`/onboarding/answer-sets/${answerSetId}`);
  };

  // No scroll anchoring: opening a cycle near the bottom grows the page downwards instead of moving it up.
  return (
    <div className="p-4 [overflow-anchor:none] md:p-6">
      {modalHolder}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        {/* The trail leads into the title on one line ("Airports › Testing kaaga airport"), so the name shows once. */}
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
          <Breadcrumbs items={[{ label: "Airports", to: "/onboarding/airports" }]} size="md" />
          <h1 className="text-xl font-semibold text-slate-800">
            {airport ? (
              <span className="flex flex-wrap items-center gap-2">
                {airport.name}
                <span className="rounded-md bg-brand-50 px-1.5 py-0.5 font-mono text-sm font-semibold text-brand-700 ring-1 ring-brand-100">
                  {airport.icaoCode}
                </span>
                {airport.iataCode && <span className="font-mono text-sm font-normal text-slate-500">{airport.iataCode}</span>}
              </span>
            ) : (
              "Airport"
            )}
          </h1>
        </div>
        {airport && (
          <Space wrap>
            <Tooltip title="Contact changes" mouseLeaveDelay={0}>
              <Button
                aria-label="Contact changes"
                onClick={() => setContactHistoryOpen(true)}
                icon={
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                }
              />
            </Tooltip>
            {canEnterAnswers && !entering && (
              <Button onClick={enterAnswers}>Enter answers by hand</Button>
            )}
            {canDelete && !live && (
              <Button type="primary" onClick={() => setAirportAction("restore")}>
                Restore airport
              </Button>
            )}
          </Space>
        )}
      </div>

      <ContactHistory
        open={contactHistoryOpen}
        onClose={() => setContactHistoryOpen(false)}
        airportId={id ?? ""}
        answerSets={answerSets}
        meta={meta}
        canRestore={live && can("answers.edit")}
        onRestored={refresh}
      />
      {error && <Alert type="error" showIcon message={error} className="!mb-4" />}
      {metaError && <Alert type="warning" showIcon message={metaError} className="!mb-4" />}
      {notice && <Alert type="warning" showIcon message={notice} className="!mb-4" closable onClose={() => setNotice(null)} />}
      {createdNote && (
        <Alert
          type="info"
          showIcon
          message="Airport added. Now add its contacts, then send the first request."
          className="!mb-4"
          closable
          onClose={() => setCreatedNote(false)}
        />
      )}
      {airport?.deletedAt && (
        <Alert
          type="error"
          showIcon
          message={`Deleted on ${formatDateTime(airport.deletedAt)} by ${deletedBy}. Restore it to make changes.`}
          className="!mb-4"
        />
      )}
      <Surface>
        <Spin spinning={!airport && !error}>
          {airport && mailing && (
            <div className={`grid min-w-0 gap-4 [&>*]:min-w-0 ${CARD_TOP_EDGE}`}>
              {entering && (
                <ManualEntryPanel
                  airport={airport}
                  onClose={(formOpen) => (formOpen ? leaveForm(() => window.scrollTo({ top: 0 })) : setEntering(false))}
                  onSaved={answersSaved}
                />
              )}
              {!entering && (
                <>
                  {live && (
                    <AirportStatusBar
                      airport={airport}
                      waitingSetId={waitingSet?.id ?? null}
                      sending={sending}
                      onSendRequest={canStartCycle ? () => setAirportAction("start") : undefined}
                      onSendReminder={can("reminders.send") ? () => openAction("reminder") : undefined}
                      onResume={canEditMailing ? () => openAction("resume") : undefined}
                      onEditAirport={canEditAirport && meta ? () => setEditing("airport") : undefined}
                      onContacts={() => {
                        chooseTab("contacts");
                        if (recipients.length === 0 && canEditAirport && meta) openRecipient({ kind: "add" });
                      }}
                    />
                  )}
                  <div>
                    <PillNav<Tab> ariaLabel="Parts of this airport" options={TABS} value={tab} onChange={chooseTab} />
                  </div>

                  {tab === "answers" && (
                    <AirportInfoCard
                      answerSet={currentAnswers}
                      meta={meta}
                      error={answersError}
                      canReveal={can("bank.reveal")}
                      emptyText={airport.currentAnswerSet ? "Loading…" : "No confirmed answers yet, so no information."}
                    />
                  )}
                  {tab === "emails" && (
                    <MailingCard
                      airportId={airport.id}
                      mailing={mailing}
                      sending={sending}
                      requestOpen={Boolean(airport.openCycle)}
                      canEdit={canEditMailing}
                      autoMailingSaving={autoMailing}
                      onAutoMailingChange={setConfirmAutoMailing}
                      onIntervalSave={(intervalDaysOverride, reason, lockVersion) =>
                        saveMailing({ intervalDaysOverride }, reason, lockVersion, "Saved.")
                      }
                      onNextEmailSave={(change, reason, lockVersion) => saveMailing(change, reason, lockVersion, "Saved.")}
                      onAction={openAction}
                    />
                  )}
                  {tab === "emails" && (
                    <Card title="Requests">
                      <Table<Cycle>
                        size="small"
                        rowKey="id"
                        pagination={false}
                        dataSource={cycles}
                        // Fixed layout keeps the first columns at their widths whatever they hold (the emails below a
                        // cycle are laid out to match); narrower windows scroll it sideways.
                        tableLayout="fixed"
                        scroll={{ x: 1040 }}
                        locale={{ emptyText: "The airport has not been asked yet." }}
                        // A cycle with emails opens by a click anywhere on its row (or Enter / Space); its emails slide
                        // open below it. Every such row stays expanded for the table: the slide is the fold.
                        rowClassName={(row) =>
                          row.emailCount === 0
                            ? ""
                            : `cursor-pointer ${openCycles.has(row.id) ? "[&>td]:!border-b-transparent [&>td]:!bg-slate-50" : ""}`
                        }
                        onRow={(row) =>
                          row.emailCount === 0
                            ? {}
                            : {
                                tabIndex: 0,
                                "aria-expanded": openCycles.has(row.id),
                                onClick: () => toggleCycle(row.id),
                                onKeyDown: (event) => {
                                  if (event.target !== event.currentTarget) return;
                                  if (event.key !== "Enter" && event.key !== " ") return;
                                  event.preventDefault();
                                  toggleCycle(row.id);
                                },
                              }
                        }
                        expandable={{
                          showExpandColumn: false,
                          expandedRowKeys: cycles.filter((row) => row.emailCount > 0).map((row) => row.id),
                          expandedRowClassName: (row) =>
                            `[&>td]:!border-0 [&>td]:!p-0 ${openCycles.has(row.id) ? "[&>td]:!bg-slate-50" : ""}`,
                          expandedRowRender: (row) => (
                            <div
                              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
                                openCycles.has(row.id) ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                              }`}
                            >
                              <div className="min-h-0 overflow-hidden">
                                {loadedCycles.has(row.id) && (
                                  <CycleEmails
                                    key={row.id}
                                    airportId={airportId}
                                    cycleId={row.id}
                                    emailKinds={meta?.emailKinds}
                                    emailStatuses={meta?.emailStatuses}
                                  />
                                )}
                              </div>
                            </div>
                          ),
                        }}
                        columns={[
                          // Fixed widths, shared with the emails below a cycle, so their columns line up with these.
                          {
                            title: "Request",
                            dataIndex: "cycleNumber",
                            width: CYCLE_COLUMN_WIDTHS.cycle,
                            render: (value: number) => `#${value}`,
                          },
                          {
                            title: "Kind",
                            dataIndex: "purpose",
                            width: CYCLE_COLUMN_WIDTHS.purpose,
                            render: (value: string) => labelOf(CYCLE_PURPOSES, value).label,
                          },
                          {
                            title: "Status",
                            dataIndex: "status",
                            width: CYCLE_COLUMN_WIDTHS.status,
                            render: (value: string) => <StatusTag list={CYCLE_STATUSES} value={value} />,
                          },
                          {
                            title: "Started",
                            dataIndex: "startedAt",
                            width: CYCLE_COLUMN_WIDTHS.started,
                            render: (value: string) => formatDateTime(value),
                          },
                          {
                            title: "Closed",
                            dataIndex: "closedAt",
                            width: CYCLE_COLUMN_WIDTHS.started,
                            render: (value: string | null) => formatDateTime(value),
                          },
                          {
                            title: "Reminders sent",
                            key: "reminders",
                            render: (_, row) =>
                              row.remindersSent
                                ? `${row.remindersSent} (last ${formatDateTime(row.lastReminderAt)})`
                                : "None",
                          },
                          { title: "Emails", dataIndex: "emailCount", width: 80 },
                          {
                            title: "",
                            key: "actions",
                            width: 140,
                            align: "right",
                            render: (_, row) =>
                              canEditMailing &&
                              row.status === "awaiting_answer" && (
                                <Button
                                  size="small"
                                  danger
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setCancelCycleId(row.id);
                                  }}
                                >
                                  Cancel request
                                </Button>
                              ),
                          },
                        ]}
                      />
                    </Card>
                  )}
                  {tab === "contacts" && (
                    <Card
                      title={`Who we email · ${recipients.length}`}
                      extra={
                        canEditAirport && (
                          <Button size="small" disabled={!meta} onClick={() => openRecipient({ kind: "add" })}>
                            Add contact
                          </Button>
                        )
                      }
                    >
                      <Table<Recipient>
                        size="small"
                        rowKey="id"
                        pagination={false}
                        dataSource={recipients}
                        scroll={{ x: true }}
                        locale={{ emptyText: "No contacts yet. Add one so the airport can be emailed." }}
                        columns={[
                          {
                            title: "Contact",
                            key: "recipient",
                            render: (_, row) => (
                              <div>
                                <div className="font-medium text-slate-800">{row.name ?? row.email}</div>
                                {row.name && <div className="text-xs text-slate-500">{row.email}</div>}
                              </div>
                            ),
                          },
                          {
                            title: "Designation",
                            key: "designation",
                            render: (_, row) =>
                              row.designation === "other"
                                ? (row.designationOther ?? "Other")
                                : optionLabel(meta?.designations, row.designation),
                          },
                          {
                            title: "Emailed as",
                            dataIndex: "mailRole",
                            render: (value: string) => optionLabel(meta?.mailRoles, value),
                          },
                          {
                            title: "Status",
                            key: "status",
                            // "Not emailed" only when no tag says why (mail role None); a bounce or Do not contact says it.
                            render: (_, row) => (
                              <div className="max-w-sm">
                                <span className="inline-flex flex-wrap gap-1">
                                  {row.usable ? (
                                    <Tag color="green">Will be emailed</Tag>
                                  ) : (
                                    !row.bounce.bouncedAt && !row.doNotContact && <Tag>Not emailed</Tag>
                                  )}
                                  {row.doNotContact && <Tag color="red">Do not contact</Tag>}
                                  {row.bounce.bouncedAt && (
                                    <Tag color="red">Bounced {formatDateTime(row.bounce.bouncedAt)}</Tag>
                                  )}
                                  {row.source === "forwarded" && row.sourceInboundEmailId && (
                                    <Link to={`/onboarding/replies/${row.sourceInboundEmailId}`}>
                                      <Tag color="purple">Forwarded</Tag>
                                    </Link>
                                  )}
                                </span>
                                {row.bounce.bouncedAt && <BounceReason reason={row.bounce.reason} address={row.email} />}
                              </div>
                            ),
                          },
                          {
                            title: "",
                            key: "actions",
                            align: "right",
                            render: (_, row) => {
                              const items = recipientMenu(row);
                              return (
                                <Space size="small">
                                  {canEditAirport && (
                                    <Button size="small" disabled={!meta} onClick={() => openRecipient({ kind: "edit", recipient: row })}>
                                      Edit
                                    </Button>
                                  )}
                                  {items && items.length > 0 && (
                                    <Dropdown
                                      trigger={["click"]}
                                      menu={{
                                        items,
                                        onClick: ({ key }) =>
                                          openRecipient({ kind: key as "role" | "contact" | "bounce" | "delete", recipient: row }),
                                      }}
                                    >
                                      <Button size="small">More</Button>
                                    </Dropdown>
                                  )}
                                </Space>
                              );
                            },
                          },
                        ]}
                      />
                    </Card>
                  )}
                  {tab === "contacts" && (
                    <VendorsCard
                      airportId={airport.id}
                      vendors={vendors}
                      error={vendorsError}
                      canEdit={canEditAirport}
                      canReveal={can("bank.reveal")}
                      onSaved={refresh}
                    />
                  )}
                  {tab === "details" && (
                    <>
                      <AirportDetailsCard
                        airport={airport}
                        operatorType={optionLabel(meta?.operatorTypes, airport.operatorType)}
                        currentAnswers={currentAnswers}
                        onEdit={canEditAirport ? () => setEditing("airport") : undefined}
                        editDisabled={!meta}
                      />
                      {canDelete && live && (
                        <Card title="Delete this airport">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <span className="text-sm text-slate-600">Stops its emails and hides it from the list. It can be restored later.</span>
                            <Button danger onClick={() => setAirportAction("delete")}>
                              Delete airport
                            </Button>
                          </div>
                        </Card>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </Spin>
      </Surface>

      <Modal
        open={action !== null}
        title={action ? ACTION_TITLES[action] : ""}
        okText={action ? ACTION_TITLES[action] : "OK"}
        confirmLoading={submitting}
        okButtonProps={{ disabled: action === "pause" && !reason.trim() }}
        onOk={submitAction}
        onCancel={() => setAction(null)}
        destroyOnHidden
      >
        <Space direction="vertical" className="w-full">
          {action === "reminder" && mailing?.blockers.some((blocker) => blocker.code === "max_reminders_reached") && (
            <Alert
              type="warning"
              showIcon
              message="No automatic reminders are left for this request. This sends one more now; without an answer, the request closes 7 days after it."
            />
          )}
          {action === "pause" && (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Until (optional; empty = until resumed)</span>
              <Input type="date" value={until} onChange={(event) => setUntil(event.target.value)} />
            </label>
          )}
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Reason{action === "pause" ? "" : " (optional)"}</span>
            {/* No resize handle: the box grows with the text instead (3 to 6 lines). */}
            <Input.TextArea
              autoSize={{ minRows: 3, maxRows: 6 }}
              style={{ resize: "none" }}
              maxLength={action === "pause" ? 255 : 2000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          {actionError && <Alert type="error" showIcon message={actionError} />}
        </Space>
      </Modal>

      {editing === "airport" && airport && meta && (
        <AirportEditModal
          airport={airport}
          operatorTypes={meta.operatorTypes}
          onSaved={(saved) => {
            queryClient.setQueryData(airportKeys.detail(airportId), saved);
            void refresh();
            toast.success("Airport saved.");
          }}
          onStale={refresh}
          onClose={() => setEditing(null)}
        />
      )}
      {confirmAutoMailing !== null && airport && (
        <ActionModal
          title={confirmAutoMailing ? "Switch automatic emails on?" : "Switch automatic emails off?"}
          okText={confirmAutoMailing ? "Switch on" : "Switch off"}
          danger={!confirmAutoMailing}
          reason="optional"
          onSubmit={(reason) => saveAutoMailing(confirmAutoMailing, reason)}
          onClose={() => setConfirmAutoMailing(null)}
        >
          <div className="text-sm text-slate-600">
            {confirmAutoMailing
              ? `${airport.icaoCode} will get reminders while a request awaits an answer, and a new request every ${airport.mailing.effectiveIntervalDays} days, sent in the sending hours.`
              : `Nothing more will be sent to ${airport.icaoCode} on its own: no reminders and no new requests. You can still send them by hand.`}
          </div>
        </ActionModal>
      )}
      {airport && meta && (recipientAction?.kind === "add" || recipientAction?.kind === "edit") && (
        <RecipientFormModal
          target={recipientAction.kind === "add" ? { airportId: airport.id } : { recipient: recipientAction.recipient }}
          designations={meta.designations}
          mailRoles={meta.mailRoles}
          canSetMailRole={canMailing}
          onCreated={recipientAdded}
          onUpdated={() => {
            toast.success("Contact saved.");
          }}
          onDone={refresh}
          onClose={() => setRecipientAction(null)}
        />
      )}
      {recipientAction?.kind === "role" && (
        <ActionModal
          title={`Email ${recipientAction.recipient.email} as`}
          reason="optional"
          okDisabled={mailRole === recipientAction.recipient.mailRole}
          onSubmit={submitRecipient}
          onClose={() => setRecipientAction(null)}
        >
          <Select className="w-full" value={mailRole} options={meta?.mailRoles ?? []} onChange={setMailRole} />
        </ActionModal>
      )}
      {recipientAction?.kind === "contact" && (
        <ActionModal
          title={
            recipientAction.recipient.doNotContact
              ? `Allow contacting ${recipientAction.recipient.email}`
              : `Do not contact ${recipientAction.recipient.email}`
          }
          okText={recipientAction.recipient.doNotContact ? "Allow contact" : "Do not contact"}
          danger={!recipientAction.recipient.doNotContact}
          reason={recipientAction.recipient.doNotContact ? "optional" : "required"}
          reasonMax={SHORT_REASON_MAX}
          onSubmit={submitRecipient}
          onClose={() => setRecipientAction(null)}
        />
      )}
      {recipientAction?.kind === "bounce" && (
        <ActionModal
          title={`Clear the bounce of ${recipientAction.recipient.email}`}
          okText="Clear bounce"
          onSubmit={submitRecipient}
          onClose={() => setRecipientAction(null)}
        />
      )}
      {airportAction === "delete" && airport && (
        <ActionModal
          title={`Delete ${airport.icaoCode}`}
          okText="Delete airport"
          danger
          errorMessages={DELETE_ERRORS}
          onSubmit={submitAirportAction}
          onClose={() => setAirportAction(null)}
        >
          <div className="text-sm">
            Deleting the airport at once:
            <ul className="ml-5 list-disc">
              <li>rejects its answers waiting for review;</li>
              <li>cancels its open request;</li>
              <li>discards its bank notices awaiting approval;</li>
              <li>withdraws its queued emails.</li>
            </ul>
            Its contacts and history stay; it can be restored later.
          </div>
        </ActionModal>
      )}
      {airportAction === "restore" && airport && (
        <ActionModal
          title={`Restore ${airport.icaoCode}`}
          okText="Restore airport"
          reasonMax={SHORT_REASON_MAX}
          errorMessages={RESTORE_ERRORS}
          onSubmit={submitAirportAction}
          onClose={() => setAirportAction(null)}
        >
          <p className="text-sm">The airport comes back with its emails paused; resume them when it is ready.</p>
        </ActionModal>
      )}
      {airportAction === "start" && (
        <ActionModal
          title="Send the request now"
          okText="Send request"
          errorMessages={START_ERRORS}
          onSubmit={submitAirportAction}
          onClose={() => setAirportAction(null)}
        >
          <p className="text-sm">The email goes out in a minute or two, also outside the sending hours.</p>
        </ActionModal>
      )}
      {cancelCycleId && (
        <ActionModal
          title="Cancel the request"
          okText="Cancel request"
          danger
          reasonMax={SHORT_REASON_MAX}
          errorMessages={CANCEL_ERRORS}
          onSubmit={cancelCycle}
          onClose={() => setCancelCycleId(null)}
        >
          <p className="text-sm">Its emails that have not gone out are withdrawn. The next request is planned one interval from today.</p>
        </ActionModal>
      )}
      {recipientAction?.kind === "delete" && (
        <ActionModal
          title={`Delete ${recipientAction.recipient.email}`}
          okText="Delete"
          danger
          onSubmit={submitRecipient}
          onClose={() => setRecipientAction(null)}
        />
      )}
    </div>
  );
};

export default AirportDetail;
