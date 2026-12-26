import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button, Tooltip } from "antd";
import { formatDate, formatDateTime } from "../format";
import { airportProblem, answerStatusLabel } from "../labels";
import { tagTone, TONES, type Tone } from "../tones";
import type { Airport } from "../types";

interface AirportStatusBarProps {
  airport: Airport;
  /** The answer set waiting for review, if any. */
  waitingSetId: string | null;
  /** An email was just queued by hand and has not gone out yet. */
  sending: boolean;
  /** What the viewer may do; an action left out shows no button. */
  onSendRequest?: () => void;
  onSendReminder?: () => void;
  onResume?: () => void;
  onEditAirport?: () => void;
  onContacts: () => void;
}

interface NextStep {
  tone: Tone;
  title: string;
  text: ReactNode;
  button?: { label: string; onClick?: () => void; to?: string; sends?: boolean; optional?: boolean };
}

/** The airport's one status in words and the one thing to do next, the most pressing first. */
const nextStep = ({ airport, waitingSetId, sending, ...on }: AirportStatusBarProps): NextStep => {
  const { mailing, answerStatus } = airport;
  const status = answerStatusLabel(answerStatus);
  const problem = airportProblem(airport);
  const step = { tone: tagTone(status.color), title: status.label };

  if (waitingSetId)
    return { ...step, text: "The airport has answered. Check the answers and confirm them.", button: { label: "Review answers", to: `/onboarding/answer-sets/${waitingSetId}` } };
  if (sending) return { ...step, text: "An email is going out now. This page updates by itself." };
  if (!airport.isActive)
    return { tone: "slate", title: "Inactive", text: "No emails are sent to an inactive airport.", button: { label: "Edit airport", onClick: on.onEditAirport } };
  if (!airport.emailContactable)
    return { ...step, text: airport.notContactableReason || "This airport is marked as one we can't email.", button: { label: "Edit airport", onClick: on.onEditAirport } };
  if (airport.recipients.to === 0)
    return { tone: "red", title: problem ?? status.label, text: "Nothing can be sent until this airport has a working email address.", button: { label: airport.recipients.bounced > 0 ? "Fix the address" : "Add contact", onClick: on.onContacts } };
  if (mailing.state === "paused" || (mailing.pauseCode && !mailing.autoMailingEnabled))
    return {
      tone: "orange",
      title: problem ?? "Emails paused",
      text: mailing.pausedUntil ? `Nothing is sent until ${formatDateTime(mailing.pausedUntil)}.` : "Nothing is sent until someone resumes the emails.",
      button: { label: "Resume emails", onClick: on.onResume },
    };

  const next = mailing.nextSendDueAt;
  switch (answerStatus) {
    case "awaiting_answer":
      return {
        ...step,
        text: `Last emailed ${formatDateTime(mailing.lastSentAt)}. ${next ? `A reminder goes out on ${formatDateTime(next)}.` : "No automatic reminder is planned."}`,
        button: { label: "Send reminder now", onClick: on.onSendReminder, sends: true },
      };
    case "up_to_date":
      return {
        ...step,
        text: `Answers confirmed ${formatDate(airport.lastConfirmedAt)}. ${next ? `We ask again on ${formatDate(next)}.` : "No repeat request is planned."}`,
        button: { label: "Ask again now", onClick: on.onSendRequest, sends: true, optional: true },
      };
    case "no_response":
      return { ...step, text: `The airport did not answer the last request. ${next ? `We ask again on ${formatDate(next)}.` : ""}`, button: { label: "Ask again now", onClick: on.onSendRequest, sends: true } };
    default:
      return {
        ...step,
        text: next ? `The first request goes out on ${formatDateTime(next)}.` : "This airport has not been asked for its data yet.",
        button: { label: "Send request", onClick: on.onSendRequest, sends: true },
      };
  }
};

/** The strip at the top of the airport page: where the airport stands, and the button for the next step (B123). */
const AirportStatusBar = (props: AirportStatusBarProps) => {
  const { tone, title, text, button } = nextStep(props);
  const sendingOff = props.airport.mailing.blockers.some((blocker) => blocker.code === "mailing_disabled");
  const blocked = Boolean(button?.sends && sendingOff);
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-5 py-4 ring-1 ${TONES[tone]}`}>
      <div className="min-w-0">
        <div className="text-lg font-semibold leading-6">{title}</div>
        <div className="mt-0.5 text-sm text-slate-700">{text}</div>
      </div>
      {button?.to && (
        <Link to={button.to}>
          <Button type="primary">{button.label}</Button>
        </Link>
      )}
      {button?.onClick && (
        <Tooltip title={blocked ? "Sending is switched off in Settings." : null}>
          <Button type={button.optional ? "default" : "primary"} disabled={blocked} onClick={button.onClick}>
            {button.label}
          </Button>
        </Tooltip>
      )}
    </div>
  );
};

export default AirportStatusBar;
