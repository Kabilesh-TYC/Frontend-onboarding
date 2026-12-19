import { queryOptions } from "@tanstack/react-query";
import type { Dashboard, EmailListItem, Page } from "../types";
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

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** Bounces are rare; one page of the newest is plenty for a week. */
const RECENT_LIMIT = 100;

/** "YYYY-MM-DD" in Asia/Kolkata (the API's date-only values, e.g. `sentFrom`). */
const indiaDate = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(ms);

/**
 * The emails not delivered in the last 7 x 24 h, as the dashboard's failedLast7Days counts them: those our side could not
 * send (failed) and those sent but bounced back. `sentFrom` is a whole day, so both lists are cut to the exact week here.
 */
export const notDeliveredQuery = () =>
  queryOptions({
    queryKey: [...dashboardKeys.all, "not-delivered"] as const,
    queryFn: async () => {
      const since = Date.now() - WEEK_MS;
      const after = (time: string | null) => time !== null && Date.parse(time) >= since;
      const [failed, bounced] = await Promise.all([
        getData<Page<EmailListItem>>("/onboarding/emails", { status: "failed", sort: "-createdAt", limit: RECENT_LIMIT }),
        getData<Page<EmailListItem>>("/onboarding/emails", {
          hasBounces: true,
          sentFrom: indiaDate(since),
          sort: "-sentAt",
          limit: RECENT_LIMIT,
        }),
      ]);
      return {
        failed: failed.items.filter((email) => after(email.failedAt)),
        bounced: bounced.items.filter((email) => after(email.sentAt)),
      };
    },
    refetchInterval: 60_000,
  });
