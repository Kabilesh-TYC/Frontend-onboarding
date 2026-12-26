import { valueLabel } from "./meta";
import type { Airport } from "./types";

/** A calculated status value with its plain text and antd Tag colour. */
export interface StatusLabel {
  value: string;
  label: string;
  color: string;
}

/** `answerStatus` (PRD API §4.2), in the order shown in filters and on the dashboard. */
export const ANSWER_STATUSES: StatusLabel[] = [
  { value: "in_review", label: "Answers to review", color: "gold" },
  { value: "awaiting_answer", label: "Waiting for answer", color: "blue" },
  { value: "up_to_date", label: "Up to date", color: "green" },
  { value: "never_asked", label: "Not asked yet", color: "default" },
  { value: "no_response", label: "No answer", color: "orange" },
  { value: "not_contactable", label: "Can't be emailed", color: "red" },
];

/** `mailingState` (PRD API §4.2). */
export const MAILING_STATES: StatusLabel[] = [
  { value: "scheduled", label: "Scheduled", color: "blue" },
  { value: "idle", label: "Nothing due", color: "default" },
  { value: "paused", label: "Paused", color: "orange" },
  { value: "off", label: "Automatic emails off", color: "default" },
  { value: "no_recipient", label: "No email address", color: "red" },
  { value: "not_contactable", label: "Not contactable", color: "red" },
  { value: "inactive", label: "Airport inactive", color: "default" },
  { value: "deleted", label: "Deleted", color: "default" },
];

/** Mailing `blockers[].code` (PRD API §4.2): why nothing is sent right now. */
export const BLOCKERS: StatusLabel[] = [
  { value: "mailing_disabled", label: "Sending is switched off in Settings", color: "red" },
  { value: "inactive", label: "Airport inactive", color: "default" },
  { value: "not_contactable", label: "No email address", color: "red" },
  { value: "auto_off", label: "Automatic emails off", color: "default" },
  { value: "paused", label: "Paused", color: "orange" },
  { value: "no_to_recipient", label: "No working email address", color: "red" },
  { value: "outside_window", label: "Outside the sending hours", color: "default" },
  { value: "blackout_date", label: "Day off", color: "default" },
  { value: "daily_limit_reached", label: "Today's sending limit reached", color: "orange" },
  { value: "max_reminders_reached", label: "All reminders sent", color: "default" },
];

/** `mailing.pauseCode` (ck_oam_pause_code). */
export const PAUSE_CODES: StatusLabel[] = [
  { value: "admin", label: "Paused by an admin", color: "orange" },
  { value: "no_to_recipient", label: "No working email address", color: "red" },
  { value: "restored", label: "Restored after deletion", color: "orange" },
  { value: "no_response", label: "No response after all reminders", color: "orange" },
];

/** Cycle `purpose` and `status` (ck_ocy_purpose, ck_ocy_status). */
export const CYCLE_PURPOSES: StatusLabel[] = [
  { value: "first_request", label: "First request", color: "default" },
  { value: "revalidation", label: "Repeat request", color: "default" },
];
export const CYCLE_STATUSES: StatusLabel[] = [
  { value: "awaiting_answer", label: "Waiting for answer", color: "blue" },
  { value: "answer_received", label: "Answer received", color: "green" },
  { value: "closed", label: "Closed", color: "default" },
  { value: "no_response", label: "No answer", color: "orange" },
  { value: "cancelled", label: "Cancelled", color: "default" },
];

/** Answer set `status`, `channel` and `parseMethod` (ck_oas_status, ck_oas_channel, ck_oas_parse_method). */
export const ANSWER_SET_STATUSES: StatusLabel[] = [
  { value: "needs_review", label: "Needs review", color: "gold" },
  { value: "confirmed", label: "Confirmed", color: "green" },
  { value: "rejected", label: "Rejected", color: "red" },
];
export const CHANNELS: StatusLabel[] = [
  { value: "hosted_form", label: "Web form", color: "default" },
  { value: "email_reply", label: "Email reply", color: "default" },
  { value: "admin_edit", label: "Entered by an admin", color: "default" },
];
export const PARSE_METHODS: StatusLabel[] = [
  { value: "form", label: "Form", color: "default" },
  { value: "rules", label: "Rules", color: "default" },
  { value: "rules_ai", label: "Rules and AI", color: "default" },
  { value: "manual", label: "Manual", color: "default" },
];

/** Bank account `validation.status` (ck_oba_validation_status). */
export const VALIDATION_STATUSES: StatusLabel[] = [
  { value: "not_validated", label: "Not checked", color: "default" },
  { value: "queued", label: "Check queued", color: "blue" },
  { value: "pending", label: "Checking", color: "blue" },
  { value: "valid", label: "Valid", color: "green" },
  { value: "invalid", label: "Invalid", color: "red" },
  { value: "name_mismatch", label: "Name mismatch", color: "red" },
  { value: "error", label: "Check failed", color: "red" },
  { value: "skipped_budget", label: "Skipped: budget used up", color: "default" },
];

/** How an answer was captured (`source` of answers, contacts and bank accounts, §4.5); shown under "Captured by". */
export const ANSWER_SOURCES: StatusLabel[] = [
  { value: "form", label: "Web form", color: "default" },
  { value: "rules", label: "Rules", color: "default" },
  { value: "ai", label: "AI", color: "purple" },
  { value: "admin", label: "Admin", color: "default" },
  { value: "carried", label: "Carried over", color: "default" },
];

/** Attachment `scanStatus` (ck_cf_scan_status). */
export const SCAN_STATUSES: StatusLabel[] = [
  { value: "not_scanned", label: "Not scanned", color: "default" },
  { value: "clean", label: "Clean", color: "green" },
  { value: "infected", label: "Infected", color: "red" },
  { value: "error", label: "Scan failed", color: "orange" },
];

/** Inbound email `matchStatus`, `processingStatus` and `kind` (ck_oie_match_status, ck_oie_processing, ck_oie_kind). */
export const MATCH_STATUSES: StatusLabel[] = [
  { value: "unmatched", label: "Not matched", color: "orange" },
  { value: "ambiguous", label: "Could be several airports", color: "gold" },
  { value: "matched", label: "Matched", color: "green" },
  { value: "ignored", label: "Ignored", color: "default" },
];
export const PROCESSING_STATUSES: StatusLabel[] = [
  { value: "received", label: "Not read yet", color: "default" },
  { value: "parsed", label: "Read", color: "blue" },
  { value: "answer_set_created", label: "Answers created", color: "green" },
  { value: "failed", label: "Could not be read", color: "red" },
  { value: "ignored", label: "Ignored", color: "default" },
];
/** B88: how a reply came (`ReplyListItem.source`). */
export const REPLY_SOURCES: StatusLabel[] = [
  { value: "email", label: "Email", color: "blue" },
  { value: "web_form", label: "Web form", color: "cyan" },
  { value: "zoho_form", label: "Zoho form", color: "purple" },
];
/** A Zoho Forms delivery's status (ck_ozs_status) and why it was not matched (§21a.1). */
export const ZOHO_STATUSES: StatusLabel[] = [
  { value: "answer_set_created", label: "Answers created", color: "green" },
  { value: "unmatched", label: "Not matched", color: "orange" },
  { value: "no_answers", label: "No answers in it", color: "default" },
  { value: "failed", label: "Could not be saved", color: "red" },
];
export const ZOHO_ERRORS: Record<string, string> = {
  ref_missing: "The form was not opened from our email's link, so it is not known which airport sent it.",
  ref_unknown: "The form's reference matches none of our emails, so it is not known which airport sent it.",
  airport_deleted: "The form came from the link in an email to an airport that has since been deleted.",
};
export const REPLY_KINDS: StatusLabel[] = [
  { value: "reply", label: "Reply", color: "blue" },
  { value: "auto_reply", label: "Automatic reply", color: "default" },
  { value: "bounce", label: "Bounced email", color: "red" },
  { value: "other", label: "Other", color: "default" },
  { value: "forward_request", label: "Forward request", color: "purple" },
];

/** What was done with each address of a forward request (B66). */
export const FORWARD_OUTCOMES: StatusLabel[] = [
  { value: "forwarded", label: "Request sent to them", color: "green" },
  { value: "already_recipient", label: "Already a contact", color: "default" },
  { value: "invalid", label: "Not a valid address", color: "red" },
  { value: "limit_reached", label: "Limit reached", color: "orange" },
];

/** Email `status` and `kind` (PRD API §10.1). */
export const EMAIL_STATUSES: StatusLabel[] = [
  { value: "awaiting_approval", label: "Waiting for approval", color: "gold" },
  { value: "queued", label: "Waiting to send", color: "blue" },
  { value: "sending", label: "Sending", color: "blue" },
  { value: "sent", label: "Sent", color: "green" },
  { value: "failed", label: "Could not be sent", color: "red" },
  { value: "unknown", label: "Delivery not confirmed", color: "orange" },
  { value: "discarded", label: "Discarded", color: "default" },
];
export const EMAIL_KINDS: StatusLabel[] = [
  { value: "request", label: "Request", color: "default" },
  { value: "reminder", label: "Reminder", color: "default" },
  { value: "bank_validation_notice", label: "Bank notice", color: "default" },
  { value: "forward", label: "Forwarded request", color: "default" },
  { value: "answers_followup", label: "Follow-up on answers", color: "default" },
];

/** Import `status` (PRD API §19). */
export const IMPORT_STATUSES: StatusLabel[] = [
  { value: "uploaded", label: "Being read", color: "blue" },
  { value: "preview_ready", label: "Preview ready, not applied", color: "gold" },
  { value: "applying", label: "Being applied", color: "blue" },
  { value: "applied", label: "Applied", color: "green" },
  { value: "cancelled", label: "Cancelled", color: "default" },
  { value: "failed", label: "Could not be read", color: "red" },
];

/** The label of a value in one of the lists above (the §5.4 rule for an unknown value). */
export const labelOf = (list: StatusLabel[], value: string): StatusLabel => find(list, value);

function find(list: StatusLabel[], value: string): StatusLabel {
  return list.find((item) => item.value === value) ?? { value, label: valueLabel(value), color: "default" };
}

export const answerStatusLabel = (value: string): StatusLabel => find(ANSWER_STATUSES, value);

/**
 * What keeps an airport from being emailed, beside its answer status (B123), or null: an inactive airport, addresses
 * that are missing or bounce, or a pause. One marked "can't be emailed" already says so in its status.
 */
export const airportProblem = (airport: Pick<Airport, "isActive" | "emailContactable" | "recipients"> & { mailing: { state: string; pauseCode: string | null } }): string | null => {
  if (!airport.isActive) return "Inactive";
  if (!airport.emailContactable) return null;
  if (airport.recipients.to === 0) return airport.recipients.bounced > 0 ? "Emails bounce" : "No email address";
  if (airport.mailing.state === "paused" && airport.mailing.pauseCode) return find(PAUSE_CODES, airport.mailing.pauseCode).label;
  return airport.recipients.bounced > 0 ? "One address bounces" : null;
};

/** "Request" / "Reminder" for `nextSendKind`. */
export const sendKindLabel = (kind: string | null): string => (kind ? valueLabel(kind) : "Email");

/** An airport's next email: a request to one that was emailed before asks it to confirm its data again. */
export const nextEmailLabel = (mailing: { nextSendKind: string | null; lastSentAt: string | null }): string =>
  mailing.nextSendKind === "request" && mailing.lastSentAt ? "Repeat request" : sendKindLabel(mailing.nextSendKind);

/** Microsoft 365 folders read by the inbox reader (PyServices B108), by their Graph well-known names. */
const MAILBOX_FOLDERS: Record<string, string> = { inbox: "Inbox", junkemail: "Junk Email" };

/** A mailbox folder as people know it: "[Gmail]/All Mail" → "All Mail", "junkemail" → "Junk Email". */
export const folderName = (folder: string): string =>
  MAILBOX_FOLDERS[folder.toLowerCase()] ?? folder.replace(/^\[Gmail\]\//, "");
