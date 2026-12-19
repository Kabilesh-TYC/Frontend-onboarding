import { queryOptions } from "@tanstack/react-query";
import type { Meta } from "../types";
import { getData } from "./fetch";

/**
 * GET /onboarding/meta (§5.4): the server's fixed lists behind the dropdowns and labels (operator types, designations,
 * email statuses, the questions…). They don't change while the app is open, so it is fetched once and kept for the
 * session. A failed load has no data, so the next page that asks loads it again.
 */
export const metaQuery = () =>
  queryOptions({
    queryKey: ["meta"] as const,
    queryFn: () => getData<Meta>("/onboarding/meta"),
    staleTime: Infinity,
    gcTime: Infinity,
  });
