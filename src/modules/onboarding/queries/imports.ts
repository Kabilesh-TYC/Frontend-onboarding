import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { Import, ImportRow, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/** Rows asked for per request when reading a whole sheet: the largest `limit` of a list (PRD API §3). */
const FETCH_LIMIT = 100;

/**
 * Airport master list imports (PRD API §19). Every key of one import starts with `importKeys.detail(id)`: the import
 * itself and its rows, per sheet and filter.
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
    placeholderData: keepPreviousData, // a list keeps the shown page while the next one loads
    queryFn: () => getData<Page<Import>>("/onboarding/imports", params),
  });

export const importQuery = (id: string) =>
  queryOptions({
    queryKey: importKeys.detail(id),
    queryFn: () => getData<Import>(`/onboarding/imports/${id}`),
  });

/**
 * Every row of one sheet (a master list has a few hundred), so sorting in the table covers all of them: page 1 says how
 * many pages there are, and the rest are read at once. `actions` narrows it to rows with those actions (added, updated…).
 */
export const importRowsQuery = (id: string, sheet: string, actions: string[]) =>
  queryOptions({
    queryKey: importKeys.rows(id, sheet, actions),
    placeholderData: keepPreviousData, // a list keeps the shown page while the next one loads
    queryFn: async () => {
      const readPage = (page: number) =>
        getData<Page<ImportRow>>(`/onboarding/imports/${id}/rows`, {
          sheet,
          page,
          limit: FETCH_LIMIT,
          action: actions.length ? actions.join(",") : undefined,
        });
      const first = await readPage(1);
      const others = Array.from({ length: Math.max(first.totalPages - 1, 0) }, (_, index) => readPage(index + 2));
      const rest = await Promise.all(others);
      return [first, ...rest].flatMap((data) => data.items);
    },
  });
