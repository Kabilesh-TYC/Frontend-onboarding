import { queryOptions } from "@tanstack/react-query";
import type { ChangeSetItem, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/** The change history (PRD API §15.1). `historyKeys.all` refreshes it after anything that writes a change. */
export const historyKeys = {
  all: ["history"] as const,
  list: (params: ListParams) => [...historyKeys.all, "list", params] as const,
};

export const historyListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: historyKeys.list(params),
    queryFn: () => getData<Page<ChangeSetItem>>("/onboarding/history", params),
  });
