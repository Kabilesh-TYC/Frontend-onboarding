import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { AiCallItem, AiUsage, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/** AI usage (PRD API §21): a month's spend and its calls. */
export const aiKeys = {
  all: ["ai"] as const,
  usage: (month: string) => [...aiKeys.all, "usage", month] as const,
  calls: (params: ListParams) => [...aiKeys.all, "calls", params] as const,
};

export const aiUsageQuery = (month: string) =>
  queryOptions({
    queryKey: aiKeys.usage(month),
    queryFn: () => getData<AiUsage>("/onboarding/ai/usage", { month }),
  });

export const aiCallsQuery = (params: ListParams) =>
  queryOptions({
    queryKey: aiKeys.calls(params),
    placeholderData: keepPreviousData, // a list keeps the shown page while the next one loads
    queryFn: () => getData<Page<AiCallItem>>("/onboarding/ai/calls", params),
  });
