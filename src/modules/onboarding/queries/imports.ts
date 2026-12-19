import { queryOptions } from "@tanstack/react-query";
import type { Import, ImportRow, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/** Rows asked for per request when reading a whole sheet. */
const FETCH_LIMIT = 100;

/**
 * Airport master list imports (PRD API §19). Every key of one import starts with `importKeys.detail(id)`, so refreshing
 * that key refreshes the import and its rows after a decision, a rebuild, an apply or a cancel.
 */
export const importKeys = {
  all: ["imports"] as const,
  list: (params: ListParams) => [...importKeys.all, "list", params] as const,
  detail: (id: string) => [...importKeys.all, "detail", id] as const,
  rows: (id: string, sheet: string, actions: string[]) => [...importKeys.detail(id), "rows", sheet, actions] as const,
};

/** The imports, newest first. */
export const importListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: importKeys.list(params),
    queryFn: () => getData<Page<Import>>("/onboarding/imports", params),
  });

export const importQuery = (id: string) =>
  queryOptions({
    queryKey: importKeys.detail(id),
    queryFn: () => getData<Import>(`/onboarding/imports/${id}`),
  });

/**
 * Every row of one sheet (a master list has a few hundred), read page by page, so sorting in the table covers all of
 * them. `actions` narrows it to rows with those actions (added, updated…).
 */
export const importRowsQuery = (id: string, sheet: string, actions: string[]) =>
  queryOptions({
    queryKey: importKeys.rows(id, sheet, actions),
    queryFn: async () => {
      const all: ImportRow[] = [];
      for (let page = 1; ; page += 1) {
        const data = await getData<Page<ImportRow>>(`/onboarding/imports/${id}/rows`, {
          sheet,
          page,
          limit: FETCH_LIMIT,
          action: actions.length ? actions.join(",") : undefined,
        });
        all.push(...data.items);
        if (page >= data.totalPages) return all;
      }
    },
  });
