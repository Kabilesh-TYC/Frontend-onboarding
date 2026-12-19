import { queryOptions } from "@tanstack/react-query";
import type { AnswerSetListItem, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/** Answer sets (PRD API §11): the review queue and each airport's sets. */
export const answerSetKeys = {
  all: ["answer-sets"] as const,
  list: (params: ListParams) => [...answerSetKeys.all, "list", params] as const,
};

export const answerSetListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: answerSetKeys.list(params),
    queryFn: () => getData<Page<AnswerSetListItem>>("/onboarding/answer-sets", params),
  });
