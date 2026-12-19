import { QueryClient, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";

/** How long loaded data counts as fresh: within it, going back to a page shows the copy without asking the server. */
const FRESH_MS = 30_000;

/**
 * The TanStack Query client of the onboarding module: one cache of everything the pages load from PyServices.
 * Data is fetched again when it is older than FRESH_MS and a page needs it, when the browser tab gets focus again, and
 * after the network comes back (the library's defaults). A failed read is retried once, but never on a 4xx answer:
 * those (403, 404, 409, 422) will not change by asking again, and an expired token is already renewed by the client.
 * Saves are never retried.
 */
export const makeQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: FRESH_MS,
        retry: (failureCount, error) => {
          const status = isAxiosError(error) ? error.response?.status : undefined;
          if (status !== undefined && status >= 400 && status < 500) return false;
          return failureCount < 1;
        },
      },
      mutations: { retry: false },
    },
  });

/**
 * After a save: everything loaded is marked out of date (TanStack's "invalidate after a mutation"). What is on screen
 * loads again now; the rest when it is next shown. One rule for every save, so no page has to know which other pages
 * the server changed (an answer confirmed also changes the airport, its history, the queue and the dashboard).
 */
export const useRefreshAll = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries();
};
