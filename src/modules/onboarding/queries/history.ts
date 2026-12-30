import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { ChangeSetDetail, ChangeSetItem, MyWork, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/** The change history (PRD API §15.1). */
export const historyKeys = {
  all: ["history"] as const,
  list: (params: ListParams) => [...historyKeys.all, "list", params] as const,
  mine: (occurredFrom: string) => [...historyKeys.all, "mine", occurredFrom] as const,
  changeSet: (id: string, airportId: string | null) => [...historyKeys.all, "change-set", id, airportId] as const,
};

export const historyListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: historyKeys.list(params),
    placeholderData: keepPreviousData, // a list keeps the shown page while the next one loads
    queryFn: () => getData<Page<ChangeSetItem>>("/onboarding/history", params),
  });

/** What the signed-in person did since that day (§15.1a). */
export const myWorkQuery = (occurredFrom: string) =>
  queryOptions({
    queryKey: historyKeys.mine(occurredFrom),
    placeholderData: keepPreviousData, // the cards stay while another period loads
    queryFn: () => getData<MyWork>("/onboarding/history/mine", { occurredFrom }),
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
