import { queryOptions } from "@tanstack/react-query";
import type { EmailDetail, EmailListItem, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/**
 * Emails (PRD API §10). `emailKeys.all` refreshes every email query at once, the lists and the single emails, e.g.
 * after an email is sent again; a list is cached per set of filters.
 */
export const emailKeys = {
  all: ["emails"] as const,
  list: (params: ListParams) => [...emailKeys.all, "list", params] as const,
  detail: (id: string) => [...emailKeys.all, "detail", id] as const,
};

export const emailListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: emailKeys.list(params),
    queryFn: () => getData<Page<EmailListItem>>("/onboarding/emails", params),
  });

export const emailQuery = (id: string) =>
  queryOptions({
    queryKey: emailKeys.detail(id),
    queryFn: () => getData<EmailDetail>(`/onboarding/emails/${id}`),
  });
