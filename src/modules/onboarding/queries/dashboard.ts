import { queryOptions } from "@tanstack/react-query";
import type { Dashboard } from "../types";
import { getData } from "./fetch";

/** The dashboard's numbers (PRD API §6.1). Every save that changes a count refreshes it with `dashboardKeys.all`. */
export const dashboardKeys = {
  all: ["dashboard"] as const,
};

/** Fetched again every minute while the dashboard is open and the browser tab is in front. */
export const dashboardQuery = () =>
  queryOptions({
    queryKey: dashboardKeys.all,
    queryFn: () => getData<Dashboard>("/onboarding/dashboard"),
    refetchInterval: 60_000,
  });
