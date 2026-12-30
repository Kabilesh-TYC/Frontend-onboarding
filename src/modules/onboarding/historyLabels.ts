import { ANSWER_SET_STATUSES, CHANNELS, CYCLE_PURPOSES, CYCLE_STATUSES, PARSE_METHODS, PAUSE_CODES, VALIDATION_STATUSES, type StatusLabel } from "./labels";
import { SETTING_META } from "./settingLabels";
import type { Meta, Option } from "./types";

/** What a change set did, in words, from its `source` (§4.8; the API sends the key). */
export const SOURCE_HEADLINES: Record<string, string> = {
  admin_edit: "Edited by an admin",
  review_confirmed: "Answers confirmed",
  review_rejected: "Answers rejected",
  airport_submission: "Answers received from the airport",
  settings: "Settings changed",
  permissions: "Permissions changed",
  superadmins: "Superadmins changed",
  system: "Changed automatically",
  excel_import: "Imported from Excel",
  restore: "Restored",
  access: "Viewed or exported",
};

/** What a person did, in words, from its code (§15.1a); a number (version, request) follows where there is one. */
export const MY_WORK_TEXT: Record<string, string> = {
  answers_confirmed: "Confirmed as version",
  answers_rejected: "Rejected",
  answers_corrected: "Corrected answers",
  answers_entered: "Entered by hand as version",
  bank_checked: "Checked a bank account",
  file_assigned: "Put a file under a question",
  request_started: "Started request",
  reminder_sent: "Sent a reminder",
  followup_drafted: "Drafted a follow-up",
  email_approved: "Approved an email",
  email_discarded: "Discarded a draft",
  email_resent: "Sent an email again",
  email_marked_sent: "Marked an email as sent",
  request_cancelled: "Cancelled a request",
  reply_matched: "Matched a reply",
  reply_ignored: "Ignored a reply",
  reply_read_again: "Had a reply read again",
  airport_added: "Added the airport",
  airport_changed: "Changed airport details",
  airport_deleted: "Deleted the airport",
  airport_restored: "Restored the airport",
  contact_added: "Added a contact",
  contact_changed: "Changed a contact",
  contact_deleted: "Removed a contact",
  mailing_paused: "Paused mailing",
  mailing_resumed: "Resumed mailing",
  mailing_changed: "Changed mailing settings",
  vendors_changed: "Changed third-party vendors",
  airports_imported: "Imported airports",
  import_cancelled: "Cancelled an import",
  restored: "Restored earlier data",
  changed: "Made a change",
};

/** Settings that no longer exist (PyServices B111, B113), still named in old history. */
const REMOVED_SETTINGS: Record<string, string> = {
  "inbox.folders": "Folders to read",
  "reminders.interval_days": "Remind every",
  "reminders.max_per_cycle": "Reminders per request",
};

/** Field names whose plain words are not their key in words. */
const FIELD_LABELS: Record<string, string> = {
  auto_mailing_enabled: "Automatic mailing",
  interval_days_override: "Own interval (days)",
  reminder_days_override: "Own reminders (days)",
  paused_until: "Paused until",
  pause_code: "Pause reason",
  pause_reason: "Pause note",
  pause_source: "Paused by",
  next_send_due_at: "Next email due",
  next_send_kind: "Next email",
  last_sent_at: "Last email sent",
  email_contactable: "Can be emailed",
  not_contactable_reason: "Why it cannot be emailed",
  is_active: "Active",
  current_answer_set_id: "Current answers",
  last_confirmed_at: "Last confirmed",
  atc_satco_applicable: "ATC / SATCO applicable",
  designation_other: "Designation (other)",
  mail_role: "To or CC",
  do_not_contact: "Do not email",
  do_not_contact_reason: "Why not to email",
  bounce_count: "Bounces",
  cycle_number: "Request number",
  closing_answer_set_id: "Closing answers",
  based_on_answer_set_id: "Based on answers",
  validation_status: "Bank check",
  bank_branch: "Bank and branch",
  ifsc: "IFSC code",
  billing_email: "Billing email",
  mismatch_ack_reason: "Name mismatch accepted because",
  mismatch_ack_at: "Name mismatch accepted",
  organization_name: "Organisation",
  phone_digits: "Phone",
};

/** Abbreviations written in capitals, and words spelt differently, after a key is turned into words. */
const WORDS: Record<string, string> = {
  icao: "ICAO",
  iata: "IATA",
  ifsc: "IFSC",
  ppr: "PPR",
  aocc: "AOCC",
  atc: "ATC",
  satco: "SATCO",
  gha: "GHA",
  ghas: "GHAs",
  mro: "MRO",
  aai: "AAI",
  ans: "ANS",
  ai: "AI",
  ip: "IP",
  cc: "CC",
  url: "URL",
  usd: "USD",
  inr: "INR",
  followup: "follow-up",
  enc: "",
};

/** "slot_followup" → "Slot follow-up", "icao_code" → "ICAO code"; "_id" / "_user_id" / "_enc" endings dropped. */
export const keyWords = (key: string): string => {
  const words = key
    .replace(/_(user_)?id$/, "")
    .split(/[_.]+/)
    .map((word) => WORDS[word] ?? word)
    .filter(Boolean)
    .join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * A history field in words: a settings key's label, a question's answer label (meta answerKeys), a fixed name, or the
 * key in words.
 */
export const historyFieldLabel = (field: string | null, meta: Meta | null): string => {
  if (!field) return "—";
  const setting = SETTING_META[field]?.label ?? REMOVED_SETTINGS[field];
  if (setting) return setting;
  const name = field.split(".").pop() ?? field;
  return meta?.answerKeys.find((item) => item.key === name)?.label ?? FIELD_LABELS[name] ?? keyWords(name);
};

const fromOptions = (options: Option[] | undefined, value: string): string | undefined =>
  options?.find((option) => option.value === value)?.label;

const fromStatus = (list: StatusLabel[], value: string): string | undefined =>
  list.find((item) => item.value === value)?.label;

/** A code value of a field in words, from the meta option list that field uses; undefined when there is none. */
export const historyCodeLabel = (field: string | null, value: string, meta: Meta | null): string | undefined => {
  const name = field?.split(".").pop() ?? "";
  switch (name) {
    case "operator_type":
      return fromOptions(meta?.operatorTypes, value);
    case "designation":
      return fromOptions(meta?.designations, value);
    case "mail_role":
      return fromOptions(meta?.mailRoles, value);
    case "category":
      return fromOptions(meta?.contactCategories, value);
    case "purpose":
      return fromOptions(meta?.bankPurposes, value) ?? fromStatus(CYCLE_PURPOSES, value);
    case "pause_code":
      return fromStatus(PAUSE_CODES, value);
    case "status":
      return fromStatus(CYCLE_STATUSES, value) ?? fromStatus(ANSWER_SET_STATUSES, value) ?? fromOptions(meta?.emailStatuses, value);
    case "channel":
      return fromStatus(CHANNELS, value);
    case "parse_method":
      return fromStatus(PARSE_METHODS, value);
    case "validation_status":
      return fromStatus(VALIDATION_STATUSES, value);
    default:
      return undefined;
  }
};
