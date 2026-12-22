import { queryOptions } from "@tanstack/react-query";
import type { MailAccounts, SettingItem, SettingOption } from "../types";
import { getData } from "./fetch";

/** Settings (PRD API §17): the stored values and the option list that says how each one is edited. */
export const settingsKeys = {
  all: ["settings"] as const,
  values: () => [...settingsKeys.all, "values"] as const,
  options: () => [...settingsKeys.all, "options"] as const,
  mail: () => [...settingsKeys.all, "mail"] as const,
};

export const settingsQuery = () =>
  queryOptions({
    queryKey: settingsKeys.values(),
    queryFn: () => getData<{ items: SettingItem[] }>("/onboarding/settings").then((data) => data.items),
  });

export const settingOptionsQuery = () =>
  queryOptions({
    queryKey: settingsKeys.options(),
    queryFn: () => getData<{ items: SettingOption[] }>("/onboarding/settings/options").then((data) => data.items),
  });

/** How long the page waits for the worker to run a connection test before saying it has not (it checks every 15 s). */
export const CHECK_WAIT_MS = 60_000;

/** A connection test asked for less than CHECK_WAIT_MS ago, still waiting for the worker. */
export const checkWaiting = (requestedAt: string | null): boolean =>
  requestedAt !== null && Date.now() - Date.parse(requestedAt) < CHECK_WAIT_MS;

/** The mail provider section (B111). Polls every 3 s while a connection test waits for the worker, for at most a minute. */
export const mailAccountsQuery = () =>
  queryOptions({
    queryKey: settingsKeys.mail(),
    queryFn: () => getData<MailAccounts>("/onboarding/mail-accounts"),
    refetchInterval: (query) =>
      query.state.data?.accounts.some((account) => checkWaiting(account.check.requestedAt)) ? 3_000 : false,
  });
