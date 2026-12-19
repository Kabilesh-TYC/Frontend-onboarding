import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { AnswerSet, AnswerSetListItem, FollowupItem, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/**
 * Answer sets (PRD API §11): the review queue and each set's page, with its follow-ups and comparisons under its key.
 */
export const answerSetKeys = {
  all: ["answer-sets"] as const,
  list: (params: ListParams) => [...answerSetKeys.all, "list", params] as const,
  detail: (id: string) => [...answerSetKeys.all, "detail", id] as const,
  followups: (id: string) => [...answerSetKeys.detail(id), "followups"] as const,
  vsPrevious: (id: string) => [...answerSetKeys.detail(id), "vs-previous"] as const,
};

export const answerSetListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: answerSetKeys.list(params),
    placeholderData: keepPreviousData, // a list keeps the shown page while the next one loads
    queryFn: () => getData<Page<AnswerSetListItem>>("/onboarding/answer-sets", params),
  });

/** One answer set with its comparison (§11.3). */
export const answerSetQuery = (id: string) =>
  queryOptions({
    queryKey: answerSetKeys.detail(id),
    queryFn: () => getData<AnswerSet>(`/onboarding/answer-sets/${id}`),
  });

/** One answer set compared with the version before it (§11.3 `compareTo=previous`), for the contact history. */
export const answerSetVsPreviousQuery = (id: string) =>
  queryOptions({
    queryKey: answerSetKeys.vsPrevious(id),
    queryFn: () => getData<AnswerSet>(`/onboarding/answer-sets/${id}`, { compareTo: "previous" }),
    staleTime: Infinity, // a confirmed version and the one before it never change
  });

/** The follow-up emails drafted or sent for one answer set (§11.11). */
export const followupsQuery = (answerSetId: string) =>
  queryOptions({
    queryKey: answerSetKeys.followups(answerSetId),
    queryFn: () =>
      getData<{ items: FollowupItem[] }>(`/onboarding/answer-sets/${answerSetId}/followups`).then((data) => data.items),
  });
