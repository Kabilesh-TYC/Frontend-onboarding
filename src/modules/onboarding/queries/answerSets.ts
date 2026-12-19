import { queryOptions } from "@tanstack/react-query";
import type { AnswerSet, AnswerSetListItem, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/**
 * Answer sets (PRD API §11): the review queue and each set's page. `answerSetKeys.all` refreshes both, e.g. after a set
 * is confirmed or rejected.
 */
export const answerSetKeys = {
  all: ["answer-sets"] as const,
  list: (params: ListParams) => [...answerSetKeys.all, "list", params] as const,
  detail: (id: string) => [...answerSetKeys.all, "detail", id] as const,
};

export const answerSetListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: answerSetKeys.list(params),
    queryFn: () => getData<Page<AnswerSetListItem>>("/onboarding/answer-sets", params),
  });

/** One answer set with its comparison (§11.3). */
export const answerSetQuery = (id: string) =>
  queryOptions({
    queryKey: answerSetKeys.detail(id),
    queryFn: () => getData<AnswerSet>(`/onboarding/answer-sets/${id}`),
  });
