import { isAxiosError } from "axios";
import type { AnswerValue, ApiErrorBody, Contact } from "./types";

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

export const formatContact = (contact: Pick<Contact, "organizationName" | "contactPerson" | "email" | "phone">): string =>
  [contact.organizationName, contact.contactPerson, contact.email, contact.phone].filter(Boolean).join(" · ") || "—";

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

/** One line for a message: "<message> (<code>)" plus 422 field details. Bodies never carry secrets (§3.3). */
export const errorText = (error: unknown): string => {
  const body = errorBody(error);
  if (!body) {
    return isAxiosError(error) && !error.response ? "PyServices could not be reached." : "The request failed.";
  }
  const text = body.message ?? body.error;
  const code = body.code ? ` (${body.code})` : "";
  const fields = (body.details ?? [])
    .filter((detail) => typeof detail.field === "string")
    .map((detail) => `${detail.field}: ${String(detail.message ?? "")}`);
  return fields.length ? `${text}${code} — ${fields.join("; ")}` : `${text}${code}`;
};

/** A 409 `stale`: the record changed since the form opened (§3.4). */
export const isStale = (error: unknown): boolean => errorBody(error)?.code === "stale";

/** Shown when an edit form of the airport page hits a 409 `stale`; the form is closed, never re-submitted. */
export const STALE_FORM_MESSAGE = "Someone else changed this airport. Reopen the form to edit the current values.";

/** Input text for a request (§3.1): trimmed, "" → null. */
export const textOrNull = (value: string): string | null => value.trim() || null;
