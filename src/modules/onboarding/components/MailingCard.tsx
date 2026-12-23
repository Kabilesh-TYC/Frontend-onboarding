import { useState } from "react";
import dayjs, { type Dayjs } from "dayjs";
import { Button, Card, DatePicker, InputNumber, Radio, Space, Tooltip } from "antd";
import { CalendarClock, CalendarOff, Mail, PauseCircle, Repeat, Send } from "lucide-react";
import { formatDate, formatDateTime } from "../format";
import { BLOCKERS, labelOf, PAUSE_CODES, sendKindLabel } from "../labels";
import { WEEKDAYS } from "../settingLabels";
import type { AirportMailing } from "../types";
import { CARD_BODY, tagTone, TONES } from "../tones";
import ActionModal from "./ActionModal";
import { Chip, LinkPanel, LinkRow } from "./CardBits";
import ToggleSwitch from "./ToggleSwitch";

interface MailingCardProps {
  airportId: string;
  mailing: AirportMailing;
  /** An email was just queued by hand and the worker has not sent it yet; the next date follows once it has. */
  sending: boolean;
  /** A request is out and not yet answered (the airport has an open cycle). */
  requestOpen: boolean;
  /** Pause/resume, the automatic-mailing switch and the interval (`mailing.edit` on a live airport). */
  canEdit: boolean;
  canSendReminder: boolean;
  /** The switch's new value while its save runs, else null. */
  autoMailingSaving: boolean | null;
  /** Asks before switching automatic mailing on or off. */
  onAutoMailingChange: (checked: boolean) => void;
  /** Saves a new revalidation interval (days, or null for the default from Settings) with the optional reason. */
  onIntervalSave: (override: number | null, reason: string, lockVersion: number) => Promise<void>;
  /** Saves the picked day of the next email (YYYY-MM-DD, or null for automatic) with the optional reason. */
  onNextSendSave: (day: string | null, reason: string, lockVersion: number) => Promise<void>;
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
 * The airport's mailing: the next email first (its day can be picked), with what holds mailing back (and a pause) right
 * under it, then one list at the foot: automatic mailing and when the revalidation request goes out (the switch after a
 * confirmation, the interval in a popup; both with an optional reason), and the airport's emails with the last send.
 * Every value is at the left and what changes or opens it at the right.
 */
const MailingCard = ({
  airportId,
  mailing,
  sending,
  requestOpen,
  canEdit,
  canSendReminder,
  autoMailingSaving,
  onAutoMailingChange,
  onIntervalSave,
  onNextSendSave,
  onAction,
}: MailingCardProps) => {
  const [pickingDay, setPickingDay] = useState(false);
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
        <div className={`flex items-center gap-2.5 px-3 py-2.5 ${planned || sending ? TONES.blue : TONES.slate}`}>
          {sending ? (
            <Send className="h-5 w-5 shrink-0" aria-hidden="true" />
          ) : planned ? (
            <CalendarClock className="h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <CalendarOff className="h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs opacity-80">Next email</div>
            <div className="flex flex-wrap items-center gap-x-1.5 text-sm font-medium">
              {sending
                ? "Sending now…"
                : planned
                  ? `${sendKindLabel(mailing.nextSendKind)} on ${formatDateTime(mailing.nextSendDueAt)}`
                  : "Nothing planned"}
              {!sending && mailing.nextSendManual && <span className="text-xs font-normal opacity-80">set by hand</span>}
            </div>
          </div>
          {planned && !sending && canEdit && <ChangeButton label="Change the day of the next email" onClick={() => setPickingDay(true)} />}
        </div>
        {!sending && mailing.blockers.length > 0 && (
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
      {pickingDay && <NextSendModal mailing={mailing} onSave={onNextSendSave} onClose={() => setPickingDay(false)} />}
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

      {/* Pinned to the card's foot: its last row is level with the Airport details card's answers panel. */}
      <div className="mt-auto pt-4">
        <LinkPanel>
          <div className="divide-y divide-slate-200">
            <LinkRow
              icon={Send}
              caption="Automatic mailing"
              value={autoOn ? "On" : "Off"}
              control={
                canEdit && (
                  <ToggleSwitch
                    checked={autoOn}
                    onChange={onAutoMailingChange}
                    disabled={autoMailingSaving !== null}
                    ariaLabel="Automatic mailing"
                  />
                )
              }
            />
            <IntervalRow mailing={mailing} requestOpen={requestOpen} canEdit={canEdit} onSave={onIntervalSave} />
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
          </div>
        </LinkPanel>
      </div>
    </Card>
  );
};

const DAY_MS = 24 * 60 * 60 * 1000;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The button at the right of a value that a popup changes. */
const ChangeButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <Button size="small" aria-label={label} onClick={onClick}>
    Change
  </Button>
);

/** The furthest day that can be picked, in days from today (as the API). */
const MAX_DAYS_AHEAD = 730;

/**
 * The popup behind the next email's Change button (PyServices B114): automatic, or a day from the calendar, for this one email.
 * Days on which nothing is sent cannot be picked; the email goes out when sending starts that day.
 */
const NextSendModal = ({
  mailing,
  onSave,
  onClose,
}: {
  mailing: AirportMailing;
  onSave: (day: string | null, reason: string, lockVersion: number) => Promise<void>;
  onClose: () => void;
}) => {
  const [openedVersion] = useState(mailing.lockVersion); // saved against the mailing as it was when the popup opened
  const saved = mailing.nextSendManual ? dayjs(mailing.nextSendDueAt).format("YYYY-MM-DD") : null;
  const [picking, setPicking] = useState(true);
  const [day, setDay] = useState<string | null>(saved);
  const next = picking ? day : null;
  const kind = sendKindLabel(mailing.nextSendKind).toLowerCase();

  return (
    <ActionModal
      title="Next email"
      reason="optional"
      okDisabled={next === saved || (picking && !day)}
      onSubmit={(reason) => onSave(next, reason, openedVersion)}
      onClose={onClose}
    >
      <div className="text-sm text-slate-600">When should the next {kind} go out?</div>
      <Radio.Group value={picking} onChange={(event) => setPicking(event.target.value)} className="!flex flex-col gap-2.5">
        <Radio value={false}>Automatic, from Settings</Radio>
        <Radio value={true}>
          <span className="inline-flex items-center gap-2">
            On
            <DatePicker
              format="D MMM YYYY"
              allowClear={false}
              value={picking && day ? dayjs(day) : null}
              disabled={!picking}
              disabledDate={(date) =>
                date.isBefore(dayjs(), "day") ||
                date.isAfter(dayjs().add(MAX_DAYS_AHEAD, "day"), "day") ||
                !mailing.sendingDays.includes(WEEKDAYS[(date.day() + 6) % 7]) ||
                mailing.daysOff.includes(date.format("YYYY-MM-DD"))
              }
              onChange={(date) => date && setDay(date.format("YYYY-MM-DD"))}
              aria-label="Day of the next email"
            />
          </span>
        </Radio>
      </Radio.Group>
      <div className="text-xs text-slate-500">
        For this {kind} only. It goes out when sending starts that day; later emails are automatic again.
      </div>
    </ActionModal>
  );
};

type IntervalMode = "default" | "days" | "date";

/**
 * "Revalidation on": when the airport is next asked to confirm its data (the interval is Settings' "Ask each airport
 * again every", or this airport's own; not the reminder gap). Shown as the planned date when a request is planned; as
 * "n days after they answer" while a request is open; else as "every n days". Its button opens a popup to change it.
 */
const IntervalRow = ({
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
    <>
      <LinkRow
        icon={Repeat}
        caption="Revalidation on"
        value={
          <>
            {when}
            {/* Only a custom value is called out; the default needs no note. */}
            {mailing.intervalDaysOverride !== null && (
              <span className="ml-1.5 text-xs font-normal text-slate-500">custom for this airport</span>
            )}
          </>
        }
        control={canEdit && <ChangeButton label="Change when the revalidation request goes out" onClick={() => setEditing(true)} />}
      />
      {editing && <IntervalModal mailing={mailing} requestOpen={requestOpen} onSave={onSave} onClose={() => setEditing(false)} />}
    </>
  );
};

/**
 * The popup behind that button: the default, a number of days, or (when a request is planned, so the interval's start is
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
  // Unknown while that date was picked by hand.
  const start = plannedAt !== null && !mailing.nextSendManual ? plannedAt - interval * DAY_MS : null;
  // A day picked on the calendar, as whole days from the interval's start (the planned send keeps its time of day).
  const daysFor = (date: Dayjs) =>
    start === null ? null : Math.round((date.startOf("day").valueOf() - dayjs(start).startOf("day").valueOf()) / DAY_MS);
  const pickedDate = start !== null && days ? dayjs(start + days * DAY_MS) : null;
  const next = mode === "default" ? null : days;

  return (
    <ActionModal
      title="Revalidation"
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
          {requestOpen
            ? "A date can be picked once the airport has answered."
            : mailing.nextSendManual
              ? "The next request's day was set by hand. Saving here makes it automatic again."
              : "A date can be picked once the next request is planned."}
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
