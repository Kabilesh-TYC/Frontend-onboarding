import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { loadErrorText } from "./format";
import { EMAIL_KINDS, labelOf, PAUSE_CODES } from "./labels";
import { airportListQuery } from "./queries/airports";
import { answerSetListQuery } from "./queries/answerSets";
import { notDeliveredQuery } from "./queries/dashboard";
import { emailListQuery } from "./queries/emails";
import { canBeMatched, replyListQuery } from "./queries/replies";
import type { AirportListItem, EmailListItem } from "./types";

/** One piece of work waiting for a person: what it is about, and the page where it is done. */
export interface TodoItem {
  key: string;
  title: string;
  detail: string;
  at: string | null;
  to: string;
  /** Its own button text, when the group's action does not apply to it. */
  action?: string;
}

export interface TodoGroup {
  key: "review" | "replies" | "approvals" | "unsent" | "airports";
  title: string;
  /** What to do, on each row's button; "Open" for someone without `permission`. */
  action: string;
  permission: string;
  /** All of them; `items` can hold fewer. */
  total: number;
  items: TodoItem[];
  /** The page with the full list, for when `items` holds fewer than `total`. */
  allTo?: string;
}

/** How often the list is read again while the app is open (it also feeds the count on the menu). */
const REFRESH = { refetchInterval: 60_000 } as const;
const MANY = 100; // the most the API gives at once

const named = (airport: { icaoCode: string; name: string }) => `${airport.icaoCode} · ${airport.name}`;
const kindOf = (email: EmailListItem) => labelOf(EMAIL_KINDS, email.kind).label;

const CHANNEL_TEXT: Record<string, string> = {
  email_reply: "Answered by replying to our email",
  hosted_form: "Answered through the web form",
};

/** Where a drafted email is approved: a bank notice on its own page, a follow-up on the answers it is about. */
const approvalPage = (email: EmailListItem) =>
  email.kind === "bank_validation_notice" ? "/onboarding/bank-notices" : `/onboarding/answer-sets/${email.answerSetId}#follow-ups`;

/**
 * Why an airport gets no emails until someone acts, or null. A pause set by a person is their choice, not work. An
 * airport with automatic mailing off is listed only when its addresses bounced.
 */
const stoppedBecause = (airport: AirportListItem): string | null => {
  if (airport.recipients.to === 0 && airport.recipients.bounced > 0) return "Emails bounce: no working address";
  if (airport.mailing.state === "no_recipient") return "No email address to write to";
  if (airport.mailing.state !== "paused" || airport.mailing.pauseCode === "admin") return null;
  return labelOf(PAUSE_CODES, airport.mailing.pauseCode ?? "").label;
};

/**
 * Everything that waits for a person, oldest kind of work first: answers to review, replies to match, emails to
 * approve, emails that did not go out and airports whose emails stopped. Read from the lists' own API calls.
 */
export const useTodo = (enabled: boolean) => {
  const review = useQuery({ ...answerSetListQuery({ status: "needs_review", sort: "submittedAt", limit: MANY }), ...REFRESH, enabled });
  const replies = useQuery({ ...replyListQuery({ matchStatus: "unmatched,ambiguous", sort: "-receivedAt", limit: MANY }), ...REFRESH, enabled });
  const approvals = useQuery({ ...emailListQuery({ status: "awaiting_approval", sort: "-createdAt", limit: MANY }), ...REFRESH, enabled });
  const failed = useQuery({ ...notDeliveredQuery(), enabled });
  const unknown = useQuery({ ...emailListQuery({ status: "unknown", sort: "-createdAt", limit: MANY }), ...REFRESH, enabled });
  const airports = useQuery({ ...airportListQuery({ mailingState: "no_recipient,paused,off", limit: MANY }), ...REFRESH, enabled });
  const results: UseQueryResult<unknown>[] = [review, replies, approvals, failed, unknown, airports];

  // An email that failed without a single try was withdrawn on purpose (e.g. its request was closed): nothing to do.
  const unsent = [...(unknown.data?.items ?? []), ...(failed.data?.failed ?? []).filter((email) => email.attemptCount > 0)];
  const stopped = (airports.data?.items ?? []).flatMap((airport) => {
    const reason = stoppedBecause(airport);
    return reason ? [{ airport, reason }] : [];
  });

  const groups: TodoGroup[] = [
    {
      key: "review",
      title: "Answers to review",
      action: "Review",
      permission: "answers.review",
      total: review.data?.total ?? 0,
      allTo: "/onboarding/review",
      items: (review.data?.items ?? []).map((set) => ({
        key: set.id,
        title: named(set.airport),
        detail: CHANNEL_TEXT[set.channel] ?? "Entered by an admin",
        at: set.submittedAt,
        to: `/onboarding/answer-sets/${set.id}`,
      })),
    },
    {
      key: "replies",
      title: "Replies to match with an airport",
      action: "Match",
      permission: "replies.match",
      total: replies.data?.total ?? 0,
      allTo: "/onboarding/replies",
      items: (replies.data?.items ?? []).map((reply) => ({
        key: reply.id,
        // The sender first: the subjects are mostly the same, being replies to the same email.
        title: [reply.fromName, reply.fromAddress].filter(Boolean).join(" · ") || "No email address given",
        detail: reply.source === "email" ? reply.subject || "(no subject)" : "Zoho form entry",
        at: reply.receivedAt,
        to: reply.source === "email" ? `/onboarding/replies/${reply.id}` : `/onboarding/replies?zoho=${reply.id}`,
        action: canBeMatched(reply) ? undefined : "Open",
      })),
    },
    {
      key: "approvals",
      title: "Emails to approve",
      action: "Check",
      permission: "answers.review",
      total: approvals.data?.total ?? 0,
      items: (approvals.data?.items ?? []).map((email) => ({
        key: email.id,
        title: named(email.airport),
        detail: kindOf(email),
        at: email.createdAt,
        to: approvalPage(email),
      })),
    },
    {
      key: "unsent",
      title: "Emails that did not go out",
      action: "Fix",
      permission: "airport_mailing.edit",
      total: unsent.length,
      items: unsent.map((email) => ({
        key: email.id,
        title: named(email.airport),
        detail: `${kindOf(email)} · ${email.status === "unknown" ? "not known whether it arrived" : "could not be sent"}`,
        at: email.failedAt ?? email.createdAt,
        to: `/onboarding/emails/${email.id}`,
      })),
    },
    {
      key: "airports",
      title: "Airports that get no emails",
      action: "Fix",
      permission: "airport_mailing.edit",
      total: stopped.length,
      items: stopped.map(({ airport, reason }) => ({
        key: airport.id,
        title: named(airport),
        detail: reason,
        at: null,
        to: `/onboarding/airports/${airport.id}#${airport.recipients.to === 0 ? "recipients" : "overview"}`,
      })),
    },
  ];

  // Everyday work stays on the page once it is done, as "caught up", but only when its list was really read; what went
  // wrong shows only while there is something to fix.
  const read: Partial<Record<TodoGroup["key"], boolean>> = {
    review: review.data !== undefined,
    replies: replies.data !== undefined,
    approvals: approvals.data !== undefined,
  };

  return {
    groups: groups.filter((group) => group.total > 0 || read[group.key]),
    count: groups.reduce((sum, group) => sum + group.total, 0),
    loading: enabled && results.some((result) => result.isPending),
    error: loadErrorText(...results.map((result) => result.error)),
  };
};
