import type { SettingOption } from "./types";

/** How the Settings page shows one key of GET /settings/options (PRD API §17), in plain words. */
export interface SettingMeta {
  label: string;
  help: string;
  section: string;
  /** Shown after a number box ("days", "₹"). */
  unit?: string;
  /** Labels of an enum / enum_list key's choices. */
  choices?: Record<string, string>;
  /** Shown for null on a nullable key. */
  nullText?: string;
  placeholder?: string;
}

export interface SettingSection {
  id: string;
  title: string;
  description?: string;
  superadminOnly?: boolean;
}

/** The cards of the page, in order. Keys not in SETTING_META go to a card named after their API group. */
export const SETTING_SECTIONS: SettingSection[] = [
  { id: "switch", title: "Sending emails" },
  { id: "window", title: "When emails are sent" },
  { id: "limits", title: "How many emails are sent" },
  { id: "cycles", title: "Requests to airports" },
  { id: "reminders", title: "Reminders" },
  { id: "inbox", title: "Mailbox and bounced emails" },
  { id: "ai", title: "Reading replies with AI" },
  { id: "bank", title: "Bank account checks", superadminOnly: true },
  { id: "privacy", title: "Privacy", superadminOnly: true },
];

const DAYS = "days";

export const SETTING_META: Record<string, SettingMeta> = {
  "mailing.enabled": {
    section: "switch",
    label: "Send emails",
    help: "When off, nothing new is queued and nothing is sent. Emails already queued wait until it is turned on again.",
  },

  "mailing.timezone": {
    section: "window",
    label: "Time zone",
    help: "Used for the sending hours, the days off, and where a day or month starts for the limits and budgets.",
  },
  "mailing.window_start": { section: "window", label: "Sending starts at", help: "Local time, 24-hour clock.", placeholder: "HH:MM" },
  "mailing.window_end": {
    section: "window",
    label: "Sending stops at",
    help: "Local time, 24-hour clock. Nothing is sent from this time on.",
    placeholder: "HH:MM",
  },
  "mailing.window_days": { section: "window", label: "Sending days", help: "Weekdays on which emails go out." },
  "mailing.blackout_dates": {
    section: "window",
    label: "Days off",
    help: "Holidays and other dates on which nothing is sent.",
    placeholder: "YYYY-MM-DD, press Enter after each",
  },
  "mailing.first_email": {
    section: "window",
    label: "First email to a new airport",
    help: "When the first request to a newly added airport goes out.",
    choices: { immediately: "At once, even outside sending hours", next_window: "In the next sending hours" },
  },

  "mailing.daily_limit": {
    section: "limits",
    label: "Daily limit",
    unit: "addresses",
    help: "Most addresses emailed in one day, To and CC counted together.",
  },
  "mailing.hourly_limit": {
    section: "limits",
    label: "Hourly limit",
    unit: "addresses",
    nullText: "No hourly limit",
    help: "Most addresses emailed in any 60 minutes, To and CC together. Leave empty for no hourly limit.",
  },
  "mailing.send_order": {
    section: "limits",
    label: "Send order",
    help: "Which queued emails go out first.",
    choices: {
      oldest_due: "Oldest first",
      requests_first: "Requests before reminders",
      reminders_first: "Reminders before requests",
    },
  },

  "mailing.default_interval_days": {
    section: "cycles",
    label: "Ask each airport again every",
    unit: DAYS,
    help: "How often an airport is asked to confirm its data, unless the airport has its own interval.",
  },
  "mailing.cycle_anchor": {
    section: "cycles",
    label: "Count the interval from",
    help: "The day the next request becomes due is counted from this date.",
    choices: { confirmed: "The day the answers were confirmed", last_sent: "The day the request was sent" },
  },
  "mailing.max_forwards_per_cycle": {
    section: "cycles",
    label: "Forwards per request",
    unit: "colleagues",
    help: "How many colleagues an airport can forward a request to. 0 turns forwarding off.",
  },
  "mailing.link_validity_days": {
    section: "cycles",
    label: "Form links stay valid for",
    unit: DAYS,
    help: "Counted from the day the email is sent.",
  },
  "mailing.no_response_retry_days": {
    section: "cycles",
    label: "Ask again after no answer",
    unit: DAYS,
    help: "Days to wait before a new request when the last one ended without an answer.",
  },
  "template.active": {
    section: "cycles",
    label: "How airports answer",
    help: "The email used for new requests and reminders.",
    choices: {
      reply: "By replying to the email",
      link: "Through our web form link",
      zoho: "Through the Zoho Forms link",
    },
  },
  "template.version.reply": {
    section: "cycles",
    label: "Reply email version",
    help: "Pick an earlier version to roll back. Applies to emails queued from now on.",
    choices: {
      latest: "Newest",
      "1": "Version 1 · the first email",
      "2": "Version 2 · adds Forward to a Colleague",
      "3": "Version 3 · with the question list",
      "4": "Version 4 · without the question list",
    },
  },
  "template.version.link": {
    section: "cycles",
    label: "Web form email version",
    help: "Pick an earlier version to roll back. Applies to emails queued from now on.",
    choices: {
      latest: "Newest",
      "1": "Version 1 · with the question list",
      "2": "Version 2 · with the question list",
      "3": "Version 3 · without the question list",
    },
  },
  "template.version.zoho": {
    section: "cycles",
    label: "Zoho Forms email version",
    help: "Pick an earlier version to roll back. Applies to emails queued from now on.",
    choices: {
      latest: "Newest",
      "1": "Version 1 · with the question list",
      "2": "Version 2 · without the question list",
    },
  },
  "template.version.forward": {
    section: "cycles",
    label: "Forwarded email version",
    help: "Pick an earlier version to roll back. Applies to emails queued from now on.",
    choices: {
      latest: "Newest",
      "1": "Version 1 · the first email",
      "2": "Version 2 · with the question list",
      "3": "Version 3 · without the question list",
    },
  },
  "zoho_forms.form_url": {
    section: "cycles",
    label: "Zoho Forms link",
    help: "The public link of the Zoho form. Needed when airports answer through the Zoho Forms link.",
    placeholder: "https://forms.zohopublic.in/…",
  },

  "reminders.enabled": { section: "reminders", label: "Automatic reminders", help: "Remind airports that have not answered yet." },
  "reminders.interval_days": {
    section: "reminders",
    label: "Remind every",
    unit: DAYS,
    help: "Counted from the last request or reminder.",
  },
  "reminders.max_per_cycle": {
    section: "reminders",
    label: "Reminders per request",
    unit: "reminders",
    help: "Reminders sent by hand count too.",
  },
  "reminders.after_max": {
    section: "reminders",
    label: "After the last reminder",
    help: "What happens when the last reminder has also gone unanswered.",
    choices: {
      no_response: "Close the request as not answered",
      pause_airport: "Close it and pause the airport",
      keep_reminding: "Keep sending reminders",
    },
  },

  "inbox.check_interval_minutes": {
    section: "inbox",
    label: "Check the mailbox every",
    unit: "minutes",
    help: "How often new replies and bounced emails are fetched.",
  },
  "inbox.folders": {
    section: "inbox",
    label: "Folders to read",
    help: "Mailbox folders searched for replies and bounced emails. Gmail: [Gmail]/All Mail, [Gmail]/Spam. Microsoft 365: inbox, junkemail.",
    placeholder: "Press Enter after each",
  },
  "bounce.no_to_action": {
    section: "inbox",
    label: "When no main address works",
    help: "When every To address of an airport has bounced or been removed.",
    choices: { pause_airport: "Pause the airport", use_cc: "Send to the CC addresses instead" },
  },

  "ai.fallback_enabled": {
    section: "ai",
    label: "Use AI",
    help: "When the rules read too few answers from a reply, AI reads it.",
  },
  "ai.trigger_threshold_pct": {
    section: "ai",
    label: "Use AI when the rules read less than",
    unit: "% of the questions",
    help: "A reply the rules read well enough is not sent to AI.",
  },
  "ai.provider": {
    section: "ai",
    label: "AI provider",
    help: "The company whose AI reads the replies.",
    choices: { anthropic: "Anthropic", openai: "OpenAI" },
  },
  "ai.model": {
    section: "ai",
    label: "AI model",
    help: "The model name exactly as the provider writes it. It needs a price in Model prices.",
  },
  "ai.monthly_budget_usd": {
    section: "ai",
    label: "Monthly AI budget",
    unit: "USD",
    help: "Once this month's spend reaches it, AI is skipped until next month.",
  },
  "ai.prices": {
    section: "ai",
    label: "Model prices",
    help: "List prices in USD per 1 million tokens, used to estimate the spend.",
  },
  "ai.usd_to_inr": { section: "ai", label: "Dollar rate", unit: "₹ per USD", help: "Used to show the AI spend in rupees." },
  "ai.timeout_seconds": {
    section: "ai",
    label: "Wait for AI at most",
    unit: "seconds",
    help: "A call that takes longer is given up.",
  },

  "bank_validation.enabled": {
    section: "bank",
    label: "Check bank accounts automatically",
    help: "Accounts are checked when answers arrive. An account that has not changed keeps its earlier result either way.",
  },
  "bank_validation.provider": {
    section: "bank",
    label: "Checking service",
    help: "Without a paid service, the IFSC code is looked up and a person records the result.",
    choices: { none: "None, checked by a person", fake: "Test service" },
  },
  "bank_validation.ifsc_lookup": {
    section: "bank",
    label: "Look up the IFSC code first",
    help: "A free lookup that runs before the checking service.",
  },
  "bank_validation.name_match_threshold_pct": {
    section: "bank",
    label: "Name match needed",
    unit: "%",
    help: "A lower score marks the account as a name mismatch.",
  },
  "bank_validation.monthly_budget_inr": {
    section: "bank",
    label: "Monthly budget for paid checks",
    unit: "₹",
    help: "Paid checks stop for the month once it is reached. 0 means no paid checks.",
  },
  "bank_validation.price_per_check_inr": {
    section: "bank",
    label: "Price of one paid check",
    unit: "₹",
    nullText: "Not set",
    help: "From the checking service. Leave empty for no paid checks.",
  },
  "bank_validation.notice_on": {
    section: "bank",
    label: "Email the airport when a check finds",
    help: "An email is drafted for the airport; it is sent only after someone approves it.",
    choices: { invalid: "Invalid account", name_mismatch: "Name mismatch", error: "Check failed" },
  },

  "privacy.record_ip": {
    section: "privacy",
    label: "Record admins' IP addresses",
    help: "Stores the IP address with each change. Keep it off until legal approval (DPDP Act 2023).",
  },
  "privacy.ip_retention_days": {
    section: "privacy",
    label: "Keep IP addresses for",
    unit: DAYS,
    help: "Stored IP addresses are deleted after this.",
  },
};

const WEEKDAY_LABELS: Record<string, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

export const WEEKDAYS = Object.keys(WEEKDAY_LABELS);

/** "mailing.daily_limit" → "Daily limit", for a key the page has no label for yet. */
const humanize = (text: string): string => {
  const words = text.replace(/[._]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The plain label, help and choice labels of a key; unknown keys get a readable fallback. */
export const settingMeta = (option: SettingOption): SettingMeta =>
  SETTING_META[option.key] ?? {
    section: option.group,
    label: humanize(option.key.split(".").pop() ?? option.key),
    help: option.description.replace(/`([^`]*)`/g, (_, inner: string) => humanize(inner).toLowerCase()),
  };

export const choiceLabel = (meta: SettingMeta, value: string): string =>
  meta.choices?.[value] ?? WEEKDAY_LABELS[value] ?? humanize(value);

/** A setting's value in words: On / Off, choice labels, "180 days", "Mon, Tue". */
export const settingValueText = (option: SettingOption, meta: SettingMeta, value: unknown): string => {
  if (value === null || value === undefined || value === "") return meta.nullText ?? "None";
  if (typeof value === "boolean") return value ? "On" : "Off";
  if (typeof value === "number") {
    const unit = meta.unit ?? "";
    if (unit === "₹") return `₹${value.toLocaleString("en-IN")}`;
    if (unit === "₹ per USD") return `₹${value} per USD`;
    if (unit === "USD") return `$${value}`;
    if (unit.startsWith("%")) return `${value}${unit}`;
    return unit ? `${value} ${unit}` : String(value);
  }
  if (typeof value === "string") return option.choices || option.type === "weekdays" ? choiceLabel(meta, value) : value;
  if (Array.isArray(value)) {
    if (!value.length) return "None";
    return value.map((item) => (option.choices || option.type === "weekdays" ? choiceLabel(meta, String(item)) : String(item))).join(", ");
  }
  if (option.type === "prices" && typeof value === "object") return `${Object.keys(value).length} models`;
  return JSON.stringify(value);
};
