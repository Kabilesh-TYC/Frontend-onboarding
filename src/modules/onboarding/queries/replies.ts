import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { InboxFolder, Page, ReplyDetail, ReplyListItem, ZohoSubmission } from "../types";
import { getData, type ListParams } from "./fetch";

/**
 * Replies and Zoho form entries (PRD API §14, §21a), and the mailbox folders they come from (§14.8).
 */
export const replyKeys = {
  all: ["replies"] as const,
  list: (params: ListParams) => [...replyKeys.all, "list", params] as const,
  detail: (id: string) => [...replyKeys.all, "detail", id] as const,
  zoho: (id: string) => [...replyKeys.all, "zoho", id] as const,
  inbox: () => [...replyKeys.all, "inbox"] as const,
};

export const replyListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: replyKeys.list(params),
    placeholderData: keepPreviousData, // a list keeps the shown page while the next one loads
    queryFn: () => getData<Page<ReplyListItem>>("/onboarding/replies", params),
  });

export const replyQuery = (id: string) =>
  queryOptions({
    queryKey: replyKeys.detail(id),
    queryFn: () => getData<ReplyDetail>(`/onboarding/replies/${id}`),
  });

export const zohoSubmissionQuery = (id: string) =>
  queryOptions({
    queryKey: replyKeys.zoho(id),
    queryFn: () => getData<ZohoSubmission>(`/onboarding/zoho-submissions/${id}`),
  });

/** The mailbox folders the inbox reader checks, with when each was last checked. */
export const inboxQuery = () =>
  queryOptions({
    queryKey: replyKeys.inbox(),
    queryFn: () => getData<{ items: InboxFolder[] }>("/onboarding/inbox").then((data) => data.items),
  });

export const toBeMatched = (reply: ReplyListItem) => reply.matchStatus === "unmatched" || reply.matchStatus === "ambiguous";

/** Bounces and forward requests hold no answers, so they are never matched to an airport (as on the reply's page). */
export const canBeMatched = (reply: ReplyListItem) =>
  toBeMatched(reply) && reply.kind !== "bounce" && reply.kind !== "forward_request";
