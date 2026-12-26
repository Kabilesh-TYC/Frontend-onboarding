import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { Alert, Button, Card, Collapse, Spin, Table, Tag, Timeline } from "antd";
import toast from "react-hot-toast";
import { useQuery } from "@tanstack/react-query";
import pyservices from "../../../pyservices/client";
import { useCan } from "../access";
import BackButton from "../components/BackButton";
import ActionModal from "../components/ActionModal";
import EmailPreview from "../components/EmailPreview";
import InfoRow from "../components/InfoRow";
import BounceReason from "../components/BounceReason";
import EmailStatusTag from "../components/EmailStatusTag";
import Surface from "../components/Surface";
import { bounceWords } from "../bounce";
import { formatBytes, formatDateTime, loadErrorText } from "../format";
import { EMAIL_KINDS, labelOf } from "../labels";
import { valueLabel } from "../meta";
import { airportQuery } from "../queries/airports";
import { dashboardQuery } from "../queries/dashboard";
import { emailQuery } from "../queries/emails";
import type { EmailAddress, EmailDetail as Email, UserRef } from "../types";
import { useRefreshAll } from "../queryClient";

type Pending = "requeue" | "mark-sent";

/** How the airport answers this email, from its template (the email templates of the onboarding module). */
const TEMPLATES: Record<string, string> = {
  reply: "By replying to the email",
  link: "Through our web form link",
  zoho: "Through the Zoho Forms link",
  forward: "By replying to the email",
  forward_link: "Through our web form link",
  forward_zoho: "Through the Zoho Forms link",
  onboarding_reply: "By replying to the email",
  onboarding_link: "Through a web form link",
  onboarding_form: "Through a web form",
  bank_notice: "Bank notice",
  answers_followup: "As the follow-up asks (reply, web form or Zoho Forms)",
};

/** The template's name in words, for Technical details (the key with its version, §24.1). */
const TEMPLATE_NAMES: Record<string, string> = {
  reply: "Reply email",
  link: "Web form link email",
  zoho: "Zoho Forms email",
  forward: "Forward email",
  forward_link: "Forward email (web form)",
  forward_zoho: "Forward email (Zoho Forms)",
  bank_notice: "Bank notice",
  answers_followup: "Follow-up email",
};

/** Gmail cuts an email's HTML at about 102 KB ("[Message clipped]"); the size is shown from this size on. */
const CLIP_WARNING_BYTES = 90 * 1024;

const copyMessageId = async (messageId: string) => {
  try {
    await navigator.clipboard.writeText(messageId);
    toast.success("Message ID copied.");
  } catch {
    toast.error("Could not copy; select the message ID and copy it by hand.");
  }
};

/** The 409 codes of §10.4 / §10.5 in plain words. */
const ACTION_ERRORS: Record<string, string> = {
  wrong_state: "This email's status changed meanwhile. Close this and look again.",
  not_mailable: "It cannot be sent now: the airport is deleted, or its request is no longer open.",
};

/**
 * The sender's `last_error` (jobs/sender.py and the withdraw paths) in words; the raw text is in Technical details.
 * Sending errors start with `send` (any mail provider) or, on emails from before that change, `smtp`.
 */
const errorWords = (error: string): string => {
  if (error === "withdrawn: airport deleted") return "Withdrawn: the airport was deleted.";
  if (error === "withdrawn: airport not mailable") return "Withdrawn: the airport could not be emailed.";
  if (error === "withdrawn: cycle closed") return "Withdrawn: its request was already closed.";
  if (error === "withdrawn: cycle cancelled") return "Withdrawn: its request was cancelled.";
  if (error === "withdrawn: answers replaced") return "Withdrawn: newer answers replaced the ones it was about.";
  if (error === "withdrawn: recipients changed") return "Withdrawn: the airport's contacts changed.";
  if (error === "withdrawn: recipient not usable") return "Withdrawn: the colleague can no longer be emailed.";
  if (error.startsWith("render_failed")) return "The email could not be built from its template.";
  if (/^(send|smtp) temporary/.test(error)) return "The mail server was busy; it is tried again.";
  if (/^(send|smtp) outcome unknown/.test(error)) return "The connection to the mail server was lost while sending.";
  const code = /^(?:send|smtp) (\d+)/.exec(error);
  if (code) return `The mail server refused it (code ${code[1]}).`;
  return "Something went wrong while sending.";
};

/** Taken back by the app before it went out (e.g. its request was closed): not a fault. */
const isWithdrawn = (email: Email): boolean => email.status === "failed" && (email.lastError?.startsWith("withdrawn") ?? false);

const userName = (user: UserRef | null): string | null => (user ? (user.name ?? null) : null);

/** "Request 1", "Reminder 2", "Bank notice". */
const kindText = (email: Email): string =>
  `${labelOf(EMAIL_KINDS, email.kind).label}${
    email.sequenceInCycle && email.kind !== "bank_validation_notice" ? ` ${email.sequenceInCycle}` : ""
  }`;

/** The email's steps that happened, for the timeline. */
const steps = (email: Email): { at: string; color: string; text: ReactNode }[] => {
  const by = (user: UserRef | null) => (userName(user) ? ` by ${userName(user)}` : "");
  const list: { at: string | null; color: string; text: ReactNode }[] = [
    {
      at: email.createdAt,
      color: "gray",
      text: email.triggeredBy.type === "system" ? "Created automatically" : `Created${by(email.triggeredBy.user)}`,
    },
    { at: email.approvedAt, color: "blue", text: `Approved${by(email.approvedBy)}` },
    { at: email.queuedAt, color: "blue", text: "Waiting to send" },
    { at: email.sendingStartedAt, color: "blue", text: "Sending started" },
    { at: email.sentAt, color: "green", text: "Sent" },
    {
      at: email.failedAt,
      color: isWithdrawn(email) ? "gray" : "red",
      text: (
        <>
          {isWithdrawn(email) ? "Not sent" : "Could not be sent"}
          {email.lastError && <span className="block text-xs text-red-600">{errorWords(email.lastError)}</span>}
        </>
      ),
    },
    {
      at: email.discardedAt,
      color: "gray",
      text: (
        <>
          Discarded{by(email.discardedBy)}
          {email.discardReason && <span className="block text-xs text-slate-500">“{email.discardReason}”</span>}
        </>
      ),
    },
  ];
  // A bounce comes back after "Sent", one per address that failed.
  for (const address of email.addresses) {
    if (!address.bouncedAt) continue;
    list.push({
      at: address.bouncedAt,
      color: "red",
      text: (
        <>
          Bounced: couldn't be delivered to {address.emailAddress}
          <span className="block text-xs font-normal text-red-600">{bounceWords(address.bounceReason, address.emailAddress)}</span>
        </>
      ),
    });
  }
  // In the order the steps happen; several often share the same minute.
  return list.filter((step): step is { at: string; color: string; text: ReactNode } => step.at !== null);
};

/** When a queued email goes out, or what it waits for (B122: what a person asked for ignores the sending hours). */
const WaitingNote = ({ email }: { email: Email }) => {
  const { data: dashboard } = useQuery(dashboardQuery());
  const { data: airport } = useQuery(airportQuery(email.airport.id));
  if (!dashboard || !airport) return null;
  const { enabled, windowOpen, nextWindowAt } = dashboard.mailing;
  const message = !enabled
    ? "Sending is switched off in Settings. This email goes out once it is on again."
    : airport.mailing.pauseCode && airport.mailing.blockers.some((blocker) => blocker.code === "paused")
      ? "Emails to this airport are paused. This email goes out once they are resumed."
      : !email.settingsSnapshot.ignoreWindow && !windowOpen
        ? `Waiting for the sending hours. It goes out from ${formatDateTime(nextWindowAt)}.`
        : "It goes out in a minute or two, unless today's sending limit is reached.";
  return <Alert type="info" showIcon message={message} />;
};

/**
 * PRD API §10.2 GET /emails/{id} with its addresses and bounces, the §10.3 preview (EmailPreview: sandboxed HTML or text, B72),
 * and with `airport_mailing.edit` §10.5 Send again (requeue; `unknown` / `failed`) and §10.4 Mark as sent (`unknown`),
 * each with a reason and the email's lockVersion.
 */
const EmailDetail = () => {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const refresh = useRefreshAll();
  const [pending, setPending] = useState<Pending | null>(null);

  const base = `/onboarding/emails/${id}`;
  const { data: email, error: loadError } = useQuery({ ...emailQuery(id ?? ""), enabled: Boolean(id) });
  const error = loadErrorText(loadError);

  const submit = async (reason: string) => {
    if (!email) return;
    const body = { reason, lockVersion: email.lockVersion };
    try {
      if (pending === "requeue") {
        await pyservices.post(`${base}/requeue`, body);
        toast.success("It goes out again in a minute or two.");
      } else {
        await pyservices.post(`${base}/mark-sent`, body);
        toast.success("Marked as sent.");
      }
    } finally {
      await refresh();
    }
  };

  const canMailing = can("airport_mailing.edit");
  const canRequeue = canMailing && (email?.status === "unknown" || email?.status === "failed");
  const canMarkSent = canMailing && email?.status === "unknown";

  return (
    <div className="p-4 md:p-6">
      {!email && <BackButton to="/onboarding/emails" label="all emails" />}
      {error && <Alert type="error" showIcon message={error} className="!my-4" />}
      <Surface>
        <Spin spinning={!email && !error}>
          {email && (
            <div className="mt-2 grid min-w-0 gap-4 [&>*]:min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="text-xl font-semibold text-slate-800">{email.subject || "(no subject)"}</h1>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {isWithdrawn(email) ? <Tag>Withdrawn</Tag> : <EmailStatusTag status={email.status} recipients={email.recipients} />}
                    <span>
                      {kindText(email)} to{" "}
                      <Link to={`/onboarding/airports/${email.airport.id}`}>
                        {email.airport.icaoCode} · {email.airport.name}
                      </Link>
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canMarkSent && <Button onClick={() => setPending("mark-sent")}>Mark as sent</Button>}
                  {canRequeue && (
                    <Button type="primary" onClick={() => setPending("requeue")}>
                      Send again
                    </Button>
                  )}
                  <BackButton to="/onboarding/emails" label="all emails" inline />
                </div>
              </div>

              {email.status === "queued" && <WaitingNote email={email} />}
              {email.status === "unknown" && (
                <Alert
                  type="warning"
                  showIcon
                  message="It is not known whether this email arrived."
                  description="The connection to the mail server was lost while sending, so it never confirmed the email. It is not sent again by itself. If the airport has answered it, mark it as sent; otherwise send it again."
                />
              )}

              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Details" size="small" className="shadow-sm">
                  <InfoRow label="Airport">
                    <Link to={`/onboarding/airports/${email.airport.id}`}>
                      {email.airport.icaoCode} · {email.airport.name}
                    </Link>
                  </InfoRow>
                  <InfoRow label="Kind">{kindText(email)}</InfoRow>
                  {email.forward && (
                    <InfoRow label="Forwarded">
                      <Link to={`/onboarding/replies/${email.forward.inboundEmailId}`}>Open the forward request</Link>
                    </InfoRow>
                  )}
                  <InfoRow label="Sent by">
                    {email.triggeredBy.type === "system" ? "Automatic" : (userName(email.triggeredBy.user) ?? "An admin")}
                  </InfoRow>
                  {email.kind !== "bank_validation_notice" && (
                    <>
                      <InfoRow label="How the airport answers">
                        {TEMPLATES[email.templateKey] ?? valueLabel(email.templateKey)}
                      </InfoRow>
                      <InfoRow label="Links valid until">{formatDateTime(email.linkExpiresAt)}</InfoRow>
                    </>
                  )}
                  <InfoRow label="Tries">{email.attemptCount}</InfoRow>
                  {email.answerSetId && (
                    <InfoRow label="About the answers">
                      <Link to={`/onboarding/answer-sets/${email.answerSetId}`}>Open the answers</Link>
                    </InfoRow>
                  )}
                </Card>

                <Card title="What happened" size="small" className="shadow-sm">
                  <Timeline
                    className="!mt-2"
                    items={steps(email).map((step) => ({
                      color: step.color,
                      children: (
                        <div className="text-sm">
                          <div className="font-medium text-slate-800">{step.text}</div>
                          <div className="text-xs text-slate-500">{formatDateTime(step.at)}</div>
                        </div>
                      ),
                    }))}
                  />
                </Card>
              </div>

              <Card
                title="Sent to"
                size="small"
                className="shadow-sm"
                extra={
                  <span className="text-xs text-slate-500">
                    {email.recipients.to} To · {email.recipients.cc} CC
                    {email.recipients.bounced > 0 && <span className="text-red-600"> · {email.recipients.bounced} bounced</span>}
                  </span>
                }
              >
                <Table<EmailAddress>
                  size="small"
                  rowKey="id"
                  pagination={false}
                  dataSource={email.addresses}
                  scroll={{ x: true }}
                  locale={{ emptyText: "No addresses." }}
                  columns={[
                    { title: "Address", dataIndex: "emailAddress", render: (value: string) => <span className="break-all">{value}</span> },
                    { title: "As", dataIndex: "role", width: 80, render: (value: string) => value.toUpperCase() },
                    {
                      title: "Bounced",
                      key: "bounced",
                      render: (_, row) =>
                        row.bouncedAt ? (
                          <span>
                            <Tag color="red" className="!m-0">
                              Bounced {formatDateTime(row.bouncedAt)}
                            </Tag>
                            <BounceReason reason={row.bounceReason} address={row.emailAddress} />
                          </span>
                        ) : (
                          <span className="text-slate-400">No</span>
                        ),
                    },
                  ]}
                />
              </Card>

              <Card title="What the airport sees" size="small" className="shadow-sm">
                {id && <EmailPreview key={id} emailId={id} />}
              </Card>

              <Collapse
                size="small"
                expandIcon={({ isActive }) => (
                  <span className="inline-block w-3 text-center text-slate-500">{isActive ? "−" : "+"}</span>
                )}
                items={[
                  {
                    key: "technical",
                    label: <span className="text-sm text-slate-500">Technical details</span>,
                    children: (
                      <div>
                        <InfoRow label="Message ID">
                          <span className="inline-flex items-center gap-2">
                            <span className="break-all font-mono text-xs font-normal">{email.messageId}</span>
                            <Button size="small" onClick={() => copyMessageId(email.messageId)}>
                              Copy
                            </Button>
                          </span>
                        </InfoRow>
                        <InfoRow label="Template">
                          {TEMPLATE_NAMES[email.templateKey] ?? valueLabel(email.templateKey)}
                          <span className="ml-1 font-normal text-slate-500">· version {email.templateVersion}</span>
                        </InfoRow>
                        {email.lastError && (
                          <InfoRow label="Last error">
                            <span className="break-all font-mono text-xs font-normal">{email.lastError}</span>
                          </InfoRow>
                        )}
                        {email.htmlSizeBytes !== null && email.htmlSizeBytes >= CLIP_WARNING_BYTES && (
                          <InfoRow label="Size">
                            <span className="font-normal text-amber-700">
                              {formatBytes(email.htmlSizeBytes)}: Gmail may cut it short at about 102 KB and hide the end
                            </span>
                          </InfoRow>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </div>
          )}
        </Spin>
      </Surface>

      {pending === "requeue" && (
        <ActionModal
          title="Send the email again"
          okText="Send again"
          errorMessages={ACTION_ERRORS}
          onSubmit={submit}
          onClose={() => setPending(null)}
        >
          <Alert
            type="warning"
            showIcon
            className="!mb-3"
            message="It goes out right away with the same links. If an earlier try did arrive, the airport gets it twice."
          />
        </ActionModal>
      )}
      {pending === "mark-sent" && (
        <ActionModal
          title="Mark the email as sent"
          okText="Mark as sent"
          errorMessages={ACTION_ERRORS}
          onSubmit={submit}
          onClose={() => setPending(null)}
        >
          <p className="mb-3 text-sm">
            Only when you know it arrived, for example because the airport answered it. It is not sent again.
          </p>
        </ActionModal>
      )}
    </div>
  );
};

export default EmailDetail;
