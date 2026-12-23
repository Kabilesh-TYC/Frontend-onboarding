import { Fragment, useContext, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Input, InputNumber, Select, Spin, Tag } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { AccessContext } from "../access";
import ActionModal from "../components/ActionModal";
import MailProviderCard from "../components/MailProviderCard";
import PricesEditor, { type Prices } from "../components/PricesEditor";
import ReminderScheduleEditor, { ReminderCount } from "../components/ReminderScheduleEditor";
import TemplatePreviewModal, { TEMPLATE_VERSION_PREFIX } from "../components/TemplatePreviewModal";
import { errorBody, formatDateTime, loadErrorText } from "../format";
import { settingOptionsQuery, settingsKeys, settingsQuery } from "../queries/settings";
import {
  choiceLabel,
  SETTING_META,
  SETTING_SECTIONS,
  settingMeta,
  settingValueText,
  WEEKDAYS,
  type SettingMeta,
  type SettingSection,
} from "../settingLabels";
import type { SettingItem, SettingOption } from "../types";
import ToggleSwitch from "../components/ToggleSwitch";
import { useRefreshAll } from "../queryClient";

/** A collected change: a new value (null included) or back to the default. */
/**
 * An unsaved change, with the key's lockVersion from when it was first edited (null while the key is at its default):
 * the save sends that one, so a newer version loaded meanwhile (another admin's save) answers 409 instead of being
 * overwritten.
 */
type Edit = ({ kind: "value"; value: unknown } | { kind: "reset" }) & { lockVersion: number | null };

/** Card titles of API groups that have keys the page has no label for yet. */
const GROUP_TITLES: Record<string, string> = {
  mailing_toggle: "Sending emails",
  mailing: "Mailing",
  ai: "Reading replies with AI",
  superadmin: "Superadmin only",
};

/** Intl.supportedValuesOf is ES2022 (the app's lib is ES2020); empty when the browser lacks it. */
const timeZones = (): string[] => {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  try {
    return intl.supportedValuesOf?.("timeZone") ?? [];
  } catch {
    return [];
  }
};

const ZONES = timeZones();

/** Rows follow the order of SETTING_META; unknown keys keep the API order after them. */
const KEY_ORDER = Object.keys(SETTING_META);
const rank = (key: string): number => (KEY_ORDER.includes(key) ? KEY_ORDER.indexOf(key) : KEY_ORDER.length);

const asList = (value: unknown): string[] => (Array.isArray(value) ? value.map((item) => String(item)) : []);

const isPrices = (value: unknown): value is Prices => typeof value === "object" && value !== null && !Array.isArray(value);

const isNumberList = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((item) => typeof item === "number");

/** One row of a card: the name and help on the left, the control on the right (below them when `wide`). */
const SettingRow = ({
  label,
  help,
  note,
  wide = false,
  children,
}: {
  label: string;
  help: string;
  note?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) => (
  <div
    className={`grid gap-x-8 gap-y-2 py-4 first:pt-1 last:pb-1 ${wide ? "" : "md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-center"}`}
  >
    <div className="min-w-0">
      <div className="font-medium text-slate-800">{label}</div>
      <div className="text-sm text-slate-500">{help}</div>
      {note && <div className="mt-1 text-xs text-slate-400">{note}</div>}
    </div>
    <div className="min-w-0">{children}</div>
  </div>
);

/**
 * PRD API §17: the visible settings in plain words (settingLabels), in topic cards, one control per `type` of
 * GET /settings/options. Changed keys are collected and sent in one PATCH /settings with a reason (`value` or `reset`,
 * each key's lockVersion); a bar at the bottom of the screen shows them while unsaved.
 * Superadmins also get the Mail provider card on top (PyServices B111), which saves on its own.
 */
const Settings = () => {
  const queryClient = useQueryClient();
  const refresh = useRefreshAll();
  const { isSuperadmin } = useContext(AccessContext);
  const [actionError, setActionError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({}); // JSON text of unknown types
  const [jsonErrors, setJsonErrors] = useState<Record<string, string>>({});
  const [keyErrors, setKeyErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState<string | null>(null); // the template.version.* key shown (B95)

  const itemsResult = useQuery(settingsQuery());
  const optionsResult = useQuery(settingOptionsQuery());
  const items = itemsResult.data ?? [];
  const options = optionsResult.data ?? [];
  const error = actionError ?? loadErrorText(itemsResult.error, optionsResult.error);
  const loading = itemsResult.isPending || optionsResult.isPending;

  const byKey = new Map(items.map((item) => [item.key, item]));
  const optionByKey = new Map(options.map((option) => [option.key, option]));
  const editedKeys = Object.keys(edits);

  const without = <T,>(record: Record<string, T>, key: string): Record<string, T> => {
    const next = { ...record };
    delete next[key];
    return next;
  };

  /** The key's lockVersion now (null at its default), kept with its first edit. */
  const versionOf = (key: string) => {
    const item = byKey.get(key);
    return item && !item.isDefault ? item.lockVersion : null;
  };

  const setValue = (key: string, value: unknown) => {
    setEdits((current) => ({
      ...current,
      [key]: { kind: "value", value, lockVersion: current[key]?.lockVersion ?? versionOf(key) },
    }));
    setKeyErrors((current) => without(current, key));
  };

  const undo = (key: string) => {
    setEdits((current) => without(current, key));
    setDrafts((current) => without(current, key));
    setJsonErrors((current) => without(current, key));
  };

  const discardAll = () => {
    setEdits({});
    setDrafts({});
    setJsonErrors({});
    setKeyErrors({});
  };

  const save = async (reason: string) => {
    const changes = Object.entries(edits).map(([key, edit]) =>
      edit.kind === "reset"
        ? { key, reset: true, lockVersion: edit.lockVersion }
        : { key, value: edit.value, lockVersion: edit.lockVersion },
    );
    try {
      const { data } = await pyservices.patch<{ items: SettingItem[] }>("/onboarding/settings", { changes, reason });
      queryClient.setQueryData(settingsQuery().queryKey, data.items);
      refresh(); // mailing settings change what the airports and the dashboard show
      discardAll();
      setActionError(null);
      toast.success("Settings saved.");
    } catch (err) {
      const body = errorBody(err);
      if (body?.code === "invalid_settings") {
        const messages: Record<string, string> = {};
        for (const detail of body.details ?? []) {
          if (typeof detail.field === "string") messages[detail.field] = String(detail.message ?? "");
        }
        setKeyErrors(messages);
        setActionError("Some values could not be saved. They are marked below.");
        return;
      }
      if (body?.code === "stale") {
        setActionError("Someone else changed the settings meanwhile. They were reloaded; check your changes and save again.");
        await queryClient.invalidateQueries({ queryKey: settingsKeys.all });
        // The changes stay, now on the versions just loaded: saving again means saving over what is shown now.
        const fresh = new Map((queryClient.getQueryData(settingsQuery().queryKey) ?? []).map((item) => [item.key, item]));
        setEdits((current) =>
          Object.fromEntries(
            Object.entries(current).map(([key, edit]) => {
              const item = fresh.get(key);
              return [key, { ...edit, lockVersion: item && !item.isDefault ? item.lockVersion : null }];
            }),
          ),
        );
        return;
      }
      throw err;
    }
  };

  const control = (option: SettingOption, meta: SettingMeta, value: unknown, disabled: boolean) => {
    const { key, type, nullable } = option;
    const choiceOptions = (choices: string[]) => choices.map((choice) => ({ value: choice, label: choiceLabel(meta, choice) }));
    switch (type) {
      case "bool":
        return (
          <ToggleSwitch
            checked={value === true}
            label={value === true ? "On" : "Off"}
            disabled={disabled}
            onChange={(checked) => setValue(key, checked)}
          />
        );
      case "int":
      case "number":
        return (
          <InputNumber
            style={{ width: meta.unit && meta.unit.length > 8 ? 260 : 200 }}
            value={typeof value === "number" ? value : null}
            min={option.min}
            max={option.max}
            precision={type === "int" ? 0 : undefined}
            placeholder={nullable ? (meta.nullText ?? "None") : undefined}
            addonAfter={meta.unit}
            disabled={disabled}
            onChange={(next) => {
              if (next !== null) setValue(key, next);
              else if (nullable) setValue(key, null);
            }}
          />
        );
      case "enum":
        return (
          <Select
            style={{ width: 320 }}
            value={typeof value === "string" ? value : undefined}
            allowClear={nullable}
            disabled={disabled}
            options={choiceOptions(option.choices ?? [])}
            onChange={(next: string | undefined) => setValue(key, next ?? null)}
          />
        );
      case "string":
      case "time":
        return (
          <Input
            style={{ width: type === "time" ? 120 : 320 }}
            value={typeof value === "string" ? value : ""}
            placeholder={meta.placeholder}
            maxLength={type === "time" ? 5 : undefined}
            disabled={disabled}
            onChange={(event) => setValue(key, event.target.value === "" && nullable ? null : event.target.value)}
          />
        );
      case "timezone": {
        const zones = new Set(ZONES);
        const stored = byKey.get(key)?.value;
        if (typeof stored === "string") zones.add(stored);
        if (typeof value === "string") zones.add(value);
        return (
          <Select
            showSearch
            style={{ width: 320 }}
            value={typeof value === "string" ? value : undefined}
            allowClear={nullable}
            disabled={disabled}
            options={[...zones].sort().map((zone) => ({ value: zone, label: zone.replace(/_/g, " ") }))}
            onChange={(next: string | undefined) => setValue(key, next ?? null)}
          />
        );
      }
      case "weekdays":
      case "enum_list":
        return (
          <Select
            mode="multiple"
            style={{ width: 320 }}
            value={asList(value)}
            disabled={disabled}
            options={choiceOptions(type === "weekdays" ? WEEKDAYS : (option.choices ?? []))}
            onChange={(next: string[]) => setValue(key, next)}
          />
        );
      case "string_list":
      case "dates":
        return (
          <Select
            mode="tags"
            style={{ width: 320 }}
            value={asList(value)}
            open={false}
            tokenSeparators={[","]}
            placeholder={meta.placeholder}
            disabled={disabled}
            onChange={(next: string[]) => setValue(key, next)}
          />
        );
      case "int_list":
        return (
          <ReminderScheduleEditor
            value={isNumberList(value) ? value : []}
            min={option.min}
            max={option.max}
            disabled={disabled}
            onChange={(next) => setValue(key, next)}
          />
        );
      case "prices":
      default:
        if (type === "prices" && isPrices(value))
          return <PricesEditor value={value} disabled={disabled} onChange={(next) => setValue(key, next)} />;
        return (
          <Input.TextArea
            className="max-w-xl font-mono text-xs"
            autoSize={{ minRows: 3, maxRows: 12 }}
            value={drafts[key] ?? JSON.stringify(value, null, 2)}
            disabled={disabled}
            onChange={(event) => {
              const text = event.target.value;
              setDrafts((current) => ({ ...current, [key]: text }));
              try {
                setValue(key, JSON.parse(text));
                setJsonErrors((current) => without(current, key));
              } catch {
                setJsonErrors((current) => ({ ...current, [key]: "This is not in the right format." }));
              }
            }}
          />
        );
    }
  };

  // Cards in SETTING_SECTIONS order; keys without a label get a card per API group after them.
  const sections: { section: SettingSection; options: SettingOption[] }[] = SETTING_SECTIONS.map((section) => ({
    section,
    options: [],
  }));
  for (const option of [...options].sort((a, b) => rank(a.key) - rank(b.key))) {
    const sectionId = settingMeta(option).section;
    let entry = sections.find((candidate) => candidate.section.id === sectionId);
    if (!entry) {
      entry = { section: { id: sectionId, title: GROUP_TITLES[sectionId] ?? "Other settings" }, options: [] };
      sections.push(entry);
    }
    entry.options.push(option);
  }
  const visible = sections.filter((entry) => entry.options.length > 0);

  const canSave = editedKeys.length > 0 && Object.keys(jsonErrors).length === 0;

  const row = (option: SettingOption) => {
    const meta = settingMeta(option);
    const item = byKey.get(option.key);
    const edit = edits[option.key];
    const value = edit?.kind === "reset" ? option.default : edit ? edit.value : item?.value;
    const message = keyErrors[option.key] ?? jsonErrors[option.key];
    const wide = option.type === "prices";
    const actions = (
      <>
        {option.key.startsWith(TEMPLATE_VERSION_PREFIX) && (
          <Button size="small" onClick={() => setPreviewing(option.key)}>
            Preview
          </Button>
        )}
        {option.nullable && edit?.kind !== "reset" && value !== null && value !== undefined && (
          <Button size="small" type="link" onClick={() => setValue(option.key, null)}>
            Clear
          </Button>
        )}
        {item && !item.isDefault && !edit && (
          <Button size="small" type="link" onClick={() =>
                setEdits((current) => ({
                  ...current,
                  [option.key]: { kind: "reset", lockVersion: current[option.key]?.lockVersion ?? versionOf(option.key) },
                }))
              }>
            Reset to default
          </Button>
        )}
        {edit && (
          <>
            <Tag color="gold" className="!m-0">
              {edit.kind === "reset" ? "Back to default, not saved" : "Not saved"}
            </Tag>
            <Button size="small" type="link" onClick={() => undo(option.key)}>
              Undo
            </Button>
          </>
        )}
      </>
    );

    const note =
      item && !item.isDefault ? (
        <>
          Changed {formatDateTime(item.updatedAt)}
          {item.updatedBy?.name ? ` by ${item.updatedBy.name}` : ""}. Default: {settingValueText(option, meta, option.default)}
        </>
      ) : (
        "Default"
      );

    return (
      <Fragment key={option.key}>
        {option.type === "int_list" && isNumberList(value) && (
          <SettingRow label="Reminders per request" help="Reminders sent by hand count too.">
            <ReminderCount
              value={value}
              max={option.maxItems}
              disabled={edit?.kind === "reset"}
              onChange={(next) => setValue(option.key, next)}
            />
          </SettingRow>
        )}
        <SettingRow label={meta.label} help={meta.help} note={note} wide={wide}>
          <div className="flex flex-wrap items-center gap-2">
            {control(option, meta, value, edit?.kind === "reset")}
            {!wide && actions}
          </div>
          {wide && <div className="mt-2 flex flex-wrap items-center gap-2">{actions}</div>}
          {message && <div className="mt-1 text-xs text-red-600">{message}</div>}
        </SettingRow>
      </Fragment>
    );
  };

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-slate-800">Settings</h1>
      </div>
      {error && <Alert type="error" showIcon message={error} className="!mb-4" closable onClose={() => setActionError(null)} />}

      <Spin spinning={loading}>
        <div className="grid gap-4">
          {isSuperadmin && <MailProviderCard />}
          {visible.map(({ section, options: sectionOptions }) => (
            <Card
              key={section.id}
              size="small"
              title={section.title}
              extra={section.superadminOnly ? <Tag className="!m-0">Superadmin only</Tag> : undefined}
              className="shadow-sm"
            >
              <div className="divide-y divide-slate-100 px-1">{sectionOptions.map(row)}</div>
            </Card>
          ))}
        </div>
      </Spin>

      {editedKeys.length > 0 && (
        <div className="sticky bottom-4 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 shadow-lg">
          <span className="text-sm font-medium text-amber-900">
            {editedKeys.length} unsaved change{editedKeys.length === 1 ? "" : "s"}
            <span className="ml-2 font-normal text-amber-800">Saved together, with a reason, and kept in the history.</span>
          </span>
          <div className="flex gap-2">
            <Button onClick={discardAll}>Discard</Button>
            <Button type="primary" disabled={!canSave} onClick={() => setSaving(true)}>
              Save changes
            </Button>
          </div>
        </div>
      )}

      {saving && (
        <ActionModal title="Save settings" okText="Save changes" onSubmit={save} onClose={() => setSaving(false)}>
          <div className="mb-3 text-sm">
            {Object.entries(edits).map(([key, edit]) => {
              const option = optionByKey.get(key);
              if (!option) return null;
              const meta = settingMeta(option);
              const before = byKey.get(key)?.value;
              const after = edit.kind === "reset" ? option.default : edit.value;
              return (
                <div key={key} className="flex items-start justify-between gap-4 border-b border-slate-100 py-2 last:border-b-0">
                  <span className="text-slate-500">{meta.label}</span>
                  <span className="text-right">
                    <span className="font-medium text-slate-800">{settingValueText(option, meta, after)}</span>
                    {edit.kind === "reset" && <span className="text-slate-500"> (default)</span>}
                    <div className="text-xs text-slate-400">was {settingValueText(option, meta, before)}</div>
                  </span>
                </div>
              );
            })}
          </div>
        </ActionModal>
      )}

      {previewing &&
        (() => {
          const option = optionByKey.get(previewing);
          if (!option) return null;
          const edit = edits[previewing];
          const value = edit?.kind === "reset" ? option.default : edit ? edit.value : byKey.get(previewing)?.value;
          return (
            <TemplatePreviewModal
              option={option}
              meta={settingMeta(option)}
              value={typeof value === "string" ? value : String(option.default)}
              onUse={(version) => setValue(previewing, version)}
              onClose={() => setPreviewing(null)}
            />
          );
        })()}
    </div>
  );
};

export default Settings;
