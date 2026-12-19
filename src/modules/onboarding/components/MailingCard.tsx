import { useState } from "react";
import dayjs, { type Dayjs } from "dayjs";
import { Button, Card, DatePicker, InputNumber, Radio, Space, Tooltip } from "antd";
import { CalendarClock, CalendarOff, Mail, PauseCircle, Pencil } from "lucide-react";
import { formatDate, formatDateTime } from "../format";
import { BLOCKERS, labelOf, PAUSE_CODES, sendKindLabel } from "../labels";
import type { AirportMailing } from "../types";
import { CARD_BODY, tagTone, TONES } from "../tones";
import ActionModal from "./ActionModal";
import { Chip, Fact, LinkPanel, LinkRow } from "./CardBits";
import ToggleSwitch from "./ToggleSwitch";

interface MailingCardProps {
  airportId: string;
  mailing: AirportMailing;
  /** A request is out and not yet answered (the airport has an open cycle). */
  requestOpen: boolean;
  /** Pause/resume, the automatic-mailing switch and the interval (`mailing.edit` on a live airport). */
  canEdit: boolean;
  canSendReminder: boolean;
  /** The switch's new value while its save runs, else null. */
  autoMailingSaving: boolean | null;
  /** Asks before switching automatic mailing on or off. */
  onAutoMailingChange: (checked: boolean) => void;
  /** Saves a new update mail interval (days, or null for the default from Settings) with the optional reason. */
  onIntervalSave: (override: number | null, reason: string, lockVersion: number) => Promise<void>;
  onAction: (action: "pause" | "resume" | "reminder") => void;
}

/**
 * Blockers that make §9.8 send-reminder refuse for certain (the same checks, mailing.py `send_reminder`), with why the
 * button is off. Others (a pause, the sending window) are left to the server's answer.
 */
const REMINDER_BLOCKS: Record<string, string> = {
  no_to_recipient: "No working To address: the last one bounced or was removed. Fix it under Recipients first.",
  mailing_disabled: "Mailing is switched off in Settings.",
  max_reminders_reached: "All reminders for this request have been sent.",
};

/**
 * The airport's mailing, matching the Airport details card: the next email first, with what holds mailing back (and a
 * pause) right under it, then its two settings, automatic mailing and when the next update mail goes out (the switch
 * after a confirmation, the interval in a popup; both with an optional reason), then the airport's emails (with the last
 * send) at the foot.
 */
const MailingCard = ({
  airportId,
  mailing,
  requestOpen,
  canEdit,
  canSendReminder,
  autoMailingSaving,
  onAutoMailingChange,
  onIntervalSave,
  onAction,
}: MailingCardProps) => {
  const autoOn = autoMailingSaving ?? mailing.autoMailingEnabled;
  const planned = Boolean(mailing.nextSendDueAt);
  const pause = mailing.pauseCode ? labelOf(PAUSE_CODES, mailing.pauseCode) : null;
  const reminderBlock = mailing.blockers.map((blocker) => REMINDER_BLOCKS[blocker.code]).find(Boolean) ?? null;
  return (
    <Card
      title="Mailing"
      className="flex h-full flex-col"
      styles={{ body: CARD_BODY }}
      extra={
        <Space wrap size="small">
          {canEdit &&
            (mailing.pauseCode ? (
              <Button size="small" onClick={() => onAction("resume")}>
                Resume
              </Button>
            ) : (
              <Button size="small" onClick={() => onAction("pause")}>
                Pause
              </Button>
            ))}
          {canSendReminder && (
            <Tooltip title={reminderBlock}>
              <Button size="small" type="primary" disabled={Boolean(reminderBlock)} onClick={() => onAction("reminder")}>
                Send reminder
              </Button>
            </Tooltip>
          )}
        </Space>
      }
    >
      {/* The next email, and right under it what is holding mailing back (when anything is). */}
      <div className="overflow-hidden rounded-lg ring-1 ring-slate-200">
        <div className={`flex items-start gap-2.5 px-3 py-2.5 ${planned ? TONES.blue : TONES.slate}`}>
          {planned ? (
            <CalendarClock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <CalendarOff className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          <div className="min-w-0">
            <div className="text-xs opacity-80">Next email</div>
            <div className="text-sm font-medium">
              {planned ? `${sendKindLabel(mailing.nextSendKind)} on ${formatDateTime(mailing.nextSendDueAt)}` : "Nothing planned"}
            </div>
          </div>
        </div>
        {mailing.blockers.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200 px-3 py-2 text-xs">
            <span className="text-slate-500">Not sending because</span>
            {mailing.blockers.map((blocker) => {
              const label = labelOf(BLOCKERS, blocker.code);
              return (
                <Chip key={blocker.code} tone={tagTone(label.color)}>
                  {label.label}
                  {blocker.until && ` until ${formatDateTime(blocker.until)}`}
                </Chip>
              );
            })}
          </div>
        )}
      </div>
      {pause && (
        <div className={`mt-2 flex items-start gap-2 rounded-lg px-3 py-2 text-xs ring-1 ${TONES[tagTone(pause.color)]}`}>
          <PauseCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="font-medium">
              {pause.label}
              {mailing.pausedUntil && ` until ${formatDateTime(mailing.pausedUntil)}`}
            </div>
            {mailing.pauseReason && <div className="mt-0.5 opacity-90">{mailing.pauseReason}</div>}
          </div>
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        <Fact label="Automatic mailing">
          {canEdit ? (
            <ToggleSwitch
              checked={autoOn}
              onChange={onAutoMailingChange}
              disabled={autoMailingSaving !== null}
              label={autoOn ? "On" : "Off"}
              ariaLabel="Automatic mailing"
              className="text-sm"
            />
          ) : (
            <Chip tone={autoOn ? "green" : "slate"}>{autoOn ? "On" : "Off"}</Chip>
          )}
        </Fact>
        <IntervalFact mailing={mailing} requestOpen={requestOpen} canEdit={canEdit} onSave={onIntervalSave} />
      </div>

      {/* Pinned to the card's foot, level with the Airport details card's answers panel; the last send lives here. */}
      <div className="mt-auto pt-5">
        <LinkPanel>
          <LinkRow
            to={`/onboarding/emails?airportId=${airportId}`}
            icon={Mail}
            caption="Emails of this airport"
            value={
              mailing.lastSentAt ? (
                `Last sent ${formatDateTime(mailing.lastSentAt)}`
              ) : (
                <span className="font-normal text-slate-400">None sent yet</span>
              )
            }
            action="View"
          />
        </LinkPanel>
      </div>
    </Card>
  );
};

const DAY_MS = 24 * 60 * 60 * 1000;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

type IntervalMode = "default" | "days" | "date";

/**
 * "Next update mail": when the airport is next asked to confirm its data (the interval is Settings' "Ask each airport
 * again every", or this airport's own; not the reminder gap). Shown as the planned date when a request is planned; as
 * "n days after they answer" while a request is open; else as "every n days". The pencil opens a popup to change it.
 */
const IntervalFact = ({
  mailing,
  requestOpen,
  canEdit,
  onSave,
}: {
  mailing: AirportMailing;
  requestOpen: boolean;
  canEdit: boolean;
  onSave: (override: number | null, reason: string, lockVersion: number) => Promise<void>;
}) => {
  const [editing, setEditing] = useState(false);
  const interval = mailing.effectiveIntervalDays;
  const plannedAt = mailing.nextSendKind === "request" && mailing.nextSendDueAt ? Date.parse(mailing.nextSendDueAt) : null;
  const when =
    plannedAt !== null
      ? formatDate(plannedAt)
      : requestOpen
        ? `${plural(interval, "day")} after they answer`
        : `Every ${plural(interval, "day")}`;
  return (
    <Fact label="Next update mail">
      <span className="flex flex-wrap items-center gap-x-1.5">
        {when}
        {/* Only a custom value is called out; the default needs no note. */}
        {mailing.intervalDaysOverride !== null && <span className="text-xs font-normal text-slate-500">custom for this airport</span>}
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label="Change when the update mail goes out"
            title="Change"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </span>
      {editing && <IntervalModal mailing={mailing} requestOpen={requestOpen} onSave={onSave} onClose={() => setEditing(false)} />}
    </Fact>
  );
};

/**
 * The popup behind the pencil: the default, a number of days, or (when a request is planned, so the interval's start is
 * known) a date, saved as the days from that start, with an optional reason kept in the history. The API keeps only
 * days, so a custom value repeats for every later request; the popup says so.
 */
const IntervalModal = ({
  mailing,
  requestOpen,
  onSave,
  onClose,
}: {
  mailing: AirportMailing;
  requestOpen: boolean;
  onSave: (override: number | null, reason: string, lockVersion: number) => Promise<void>;
  onClose: () => void;
}) => {
  const [openedVersion] = useState(mailing.lockVersion); // saved against the mailing as it was when the popup opened
  const isCustom = mailing.intervalDaysOverride !== null;
  const interval = mailing.effectiveIntervalDays;
  const [mode, setMode] = useState<IntervalMode>(isCustom ? "days" : "default");
  const [days, setDays] = useState<number | null>(mailing.intervalDaysOverride ?? interval);
  const plannedAt = mailing.nextSendKind === "request" && mailing.nextSendDueAt ? Date.parse(mailing.nextSendDueAt) : null;
  // Where the interval counts from (the confirmation, or the last request's send): the planned date less the interval.
  const start = plannedAt !== null ? plannedAt - interval * DAY_MS : null;
  // A day picked on the calendar, as whole days from the interval's start (the planned send keeps its time of day).
  const daysFor = (date: Dayjs) =>
    start === null ? null : Math.round((date.startOf("day").valueOf() - dayjs(start).startOf("day").valueOf()) / DAY_MS);
  const pickedDate = start !== null && days ? dayjs(start + days * DAY_MS) : null;
  const next = mode === "default" ? null : days;

  return (
    <ActionModal
      title="Next update mail"
      reason="optional"
      okDisabled={next === mailing.intervalDaysOverride || (mode !== "default" && !days)}
      onSubmit={(reason) => onSave(next, reason, openedVersion)}
      onClose={onClose}
    >
      <div className="text-sm text-slate-600">When should this airport be asked to confirm its data again?</div>
      <Radio.Group value={mode} onChange={(event) => setMode(event.target.value)} className="!flex flex-col gap-2.5">
        <Radio value="default">Default from Settings{!isCustom && ` (${plural(interval, "day")})`}</Radio>
        <Radio value="days">
          <span className="inline-flex items-center gap-2">
            In
            <InputNumber
              min={1}
              max={730}
              precision={0}
              value={mode === "days" ? days : null}
              disabled={mode !== "days"}
              onChange={(value) => setDays(value)}
              aria-label="Days"
              className="!w-24"
            />
            days
          </span>
        </Radio>
        <Radio value="date" disabled={start === null}>
          <span className="inline-flex items-center gap-2">
            On
            <DatePicker
              format="D MMM YYYY"
              allowClear={false}
              value={mode === "date" ? pickedDate : null}
              disabled={mode !== "date"}
              disabledDate={(date) => {
                const count = daysFor(date);
                return count === null || count < 1 || count > 730 || date.isBefore(dayjs(), "day");
              }}
              onChange={(date) => date && setDays(daysFor(date))}
              aria-label="Date"
            />
          </span>
        </Radio>
      </Radio.Group>
      {start === null && (
        <div className="text-xs text-slate-500">
          {requestOpen ? "A date can be picked once the airport has answered." : "A date can be picked once the next request is planned."}
        </div>
      )}
      {mode !== "default" && days ? (
        <div className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {start !== null ? `Next on ${formatDate(start + days * DAY_MS)}, then every ` : "Every "}
          {plural(days, "day")} for every later request too.
        </div>
      ) : null}
    </ActionModal>
  );
};

export default MailingCard;
