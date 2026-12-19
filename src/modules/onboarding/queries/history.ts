import { queryOptions } from "@tanstack/react-query";
import type { ChangeSetDetail, ChangeSetItem, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/** The change history (PRD API §15.1). `historyKeys.all` refreshes it after anything that writes a change. */
export const historyKeys = {
  all: ["history"] as const,
  list: (params: ListParams) => [...historyKeys.all, "list", params] as const,
  changeSet: (id: string, airportId: string | null) => [...historyKeys.all, "change-set", id, airportId] as const,
};

export const historyListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: historyKeys.list(params),
    queryFn: () => getData<Page<ChangeSetItem>>("/onboarding/history", params),
  });

/**
 * One change set's field changes (§15.2), only those of `airportId` when given. Change sets never change
 * (append-only), so a loaded one is never fetched again.
 */
export const changeSetQuery = (id: string, airportId: string | null) =>
  queryOptions({
    queryKey: historyKeys.changeSet(id, airportId),
    queryFn: () => getData<ChangeSetDetail>(`/onboarding/change-sets/${id}`, airportId ? { airportId } : undefined),
    staleTime: Infinity,
  });
