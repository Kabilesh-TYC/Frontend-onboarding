import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { EmailDetail, EmailListItem, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/**
 * Emails (PRD API §10): the lists, each cached per set of filters, and the single emails.
 */
export const emailKeys = {
  all: ["emails"] as const,
  list: (params: ListParams) => [...emailKeys.all, "list", params] as const,
  detail: (id: string) => [...emailKeys.all, "detail", id] as const,
};

export const emailListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: emailKeys.list(params),
    placeholderData: keepPreviousData, // a list keeps the shown page while the next one loads
    queryFn: () => getData<Page<EmailListItem>>("/onboarding/emails", params),
  });

export const emailQuery = (id: string) =>
  queryOptions({
    queryKey: emailKeys.detail(id),
    queryFn: () => getData<EmailDetail>(`/onboarding/emails/${id}`),
  });
