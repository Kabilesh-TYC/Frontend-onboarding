import { isAxiosError } from "axios";
import { historyFieldLabel } from "./historyLabels";
import type { AnswerSet, AnswerValue, ApiErrorBody, Attachment, Contact } from "./types";

const dateTimeFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  dateStyle: "medium",
  timeStyle: "short",
});

const dateFormat = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" });

/** The day of an API time, in Asia/Kolkata ("21 Oct 2026"). */
export const formatDate = (value: string | number | null | undefined): string =>
  value === null || value === undefined ? "—" : dateFormat.format(new Date(value));

/** API times are UTC ("Z"); shown in Asia/Kolkata. */
export const formatDateTime = (value: string | null | undefined): string =>
  value ? dateTimeFormat.format(new Date(value)) : "—";

const shortDateTimeFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

/** "29 Dec, 10:03 pm" (IST): a recent time in a narrow column, without the year. */
export const formatShortDateTime = (value: string): string => shortDateTimeFormat.format(new Date(value));

/** "3 h ago", "2 days ago". */
export const timeAgo = (value: string): string => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

export const formatValue = (value: AnswerValue | undefined): string => {
  if (value === true) return "Yes";
  if (value === false) return "No";
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
};

/** Any API value as text: arrays joined with ", ", empty as "—", objects as JSON. */
/**
 * Text for reading: each line trimmed, at most one blank line in a row, none at the start or
 * end. For the text part of an email, which keeps the indentation of the HTML it was made from.
 */
export const tidyText = (text: string): string =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim()) // trim() also removes non-breaking spaces
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export const formatPlain = (value: unknown): string => {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.length ? value.map((item) => formatPlain(item)).join(", ") : "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const STATUS_COLORS: Record<string, string> = {
  // imports (§19)
  uploaded: "blue",
  preview_ready: "blue",
  applying: "gold",
  applied: "green",
  cancelled: "default",
  failed: "red",
  // emails and bank notices (§12.7)
  awaiting_approval: "gold",
  queued: "blue",
  sending: "blue",
  sent: "green",
  unknown: "orange",
  discarded: "default",
  // replies (§14)
  matched: "green",
  unmatched: "gold",
  ambiguous: "orange",
  ignored: "default",
  // import row actions (§19.2)
  add: "green",
  update: "blue",
  unchanged: "default",
  skip: "default",
  conflict: "orange",
};

/** The antd Tag colour of a status value (default when it has none). */
export const statusColor = (value: string): string => STATUS_COLORS[value] ?? "default";

export const formatBytes = (bytes: number): string =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KiB` : `${(bytes / 1024 / 1024).toFixed(2)} MiB`;

/** The files that count for an answer set: its own, and those kept from an earlier version (marked `kept`). */
export const filesOf = (answerSet: AnswerSet): Attachment[] => [
  ...answerSet.attachments,
  ...(answerSet.earlierAttachments ?? []).map((file) => ({ ...file, kept: true })),
];

export const formatContact = (contact: Pick<Contact, "organizationName" | "contactPerson" | "email" | "phone">): string =>
  [contact.organizationName, contact.contactPerson, contact.email, contact.phone].filter(Boolean).join(" · ") || "—";

/**
 * Contacts with those of one organisation, and in it of one person (exactly the same names), together, in the order
 * they first appear. `organization` and `person` are the names to show on a contact: only on the first of theirs, so
 * each is read once above its emails and phones. One without any name says "No name" after others, so its phone is not
 * read as the person's above it.
 */
export const byPerson = (contacts: Contact[]): { contact: Contact; organization: string | null; person: string | null }[] => {
  const organizations = new Map<string, Map<string, Contact[]>>();
  for (const contact of contacts) {
    const people = organizations.get(contact.organizationName ?? "") ?? new Map<string, Contact[]>();
    people.set(contact.contactPerson ?? "", [...(people.get(contact.contactPerson ?? "") ?? []), contact]);
    organizations.set(contact.organizationName ?? "", people);
  }
  return [...organizations.values()].flatMap((people, organizationAt) =>
    [...people.values()].flatMap((own, personAt) => {
      const organization = personAt === 0 ? own[0].organizationName : null;
      const unnamed = organization === null && organizationAt + personAt > 0 ? "No name" : null;
      return own.map((contact, at) => ({
        contact,
        organization: at === 0 ? organization : null,
        person: at === 0 ? contact.contactPerson ?? unnamed : null,
      }));
    }),
  );
};

/** The error body of a PyServices call (PRD API §3.3), or null for network and other errors. */
export const errorBody = (error: unknown): ApiErrorBody | null => {
  if (isAxiosError(error) && error.response?.data && typeof error.response.data === "object") {
    return error.response.data as ApiErrorBody;
  }
  return null;
};

/** The first of a page's load errors (a query's `error`, null when there is none) as one line, or null. */
export const loadErrorText = (...errors: unknown[]): string | null => {
  const error = errors.find(Boolean);
  return error ? errorText(error) : null;
};

/** The API's messages that say only that something is wrong; what is wrong is then in the details (§3.3). */
const GENERIC_MESSAGES = ["The request is invalid.", "The settings are invalid."];

/** A detail's field in words: "rows.0.bank.accountNumber" → "Account number", as History names it. */
const fieldLabel = (path: string): string =>
  historyFieldLabel(
    path
      .split(".")
      .filter((part) => !/^\d+$/.test(part))
      .join(".")
      .replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
    null,
  );

/**
 * An error as one line for people: the API's message, or its details when the message says nothing. Never the error code
 * or a field's name in the API; callers that act on a code read `errorBody`.
 */
export const errorText = (error: unknown): string => {
  const body = errorBody(error);
  if (!body) {
    return isAxiosError(error) && !error.response
      ? "The server could not be reached. Try again in a moment."
      : "Something went wrong. Try again.";
  }
  const text = body.message ?? body.error;
  if (!GENERIC_MESSAGES.includes(text)) return text;
  const details = (body.details ?? []).filter((detail) => typeof detail.message === "string");
  if (!details.length) return "Some of the values are not valid. Check them and try again.";
  return details
    .map((detail) => (typeof detail.field === "string" ? `${fieldLabel(detail.field)}: ${detail.message}` : String(detail.message)))
    .join("; ");
};

/** A 409 `stale`: the record changed since the form opened (§3.4). */
export const isStale = (error: unknown): boolean => errorBody(error)?.code === "stale";

/** Shown when an edit form of the airport page hits a 409 `stale`; the form is closed, never re-submitted. */
export const STALE_FORM_MESSAGE = "Someone else changed this airport. Reopen the form to edit the current values.";

/** Input text for a request (§3.1): trimmed, "" → null. */
export const textOrNull = (value: string): string | null => value.trim() || null;
