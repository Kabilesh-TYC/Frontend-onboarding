import { queryOptions } from "@tanstack/react-query";
import type { SettingItem, SettingOption } from "../types";
import { getData } from "./fetch";

/** Settings (PRD API §17): the stored values and the option list that says how each one is edited. */
export const settingsKeys = {
  all: ["settings"] as const,
  values: () => [...settingsKeys.all, "values"] as const,
  options: () => [...settingsKeys.all, "options"] as const,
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
