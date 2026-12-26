import { useState } from "react";
import dayjs, { type Dayjs } from "dayjs";
import { Button, DatePicker, Radio } from "antd";
import { formatDate } from "../format";
import { nextEmailLabel } from "../labels";
import { WEEKDAYS } from "../settingLabels";
import type { AirportMailing, MailingUpdateBody } from "../types";
import ActionModal from "./ActionModal";
import ReminderScheduleEditor, { ReminderCount } from "./ReminderScheduleEditor";

/** The API's limits: the furthest day of the next email, and those of the `reminders.schedule_days` setting. */
const MAX_DAYS_AHEAD = 730;
const MAX_WAIT_DAYS = 90;
const MAX_REMINDERS = 10;

const asDay = (date: Dayjs) => date.format("YYYY-MM-DD");
const later = (a: Dayjs, b: Dayjs) => (a.isAfter(b) ? a : b);

const isSendingDay = (mailing: AirportMailing, date: Dayjs) =>
  mailing.sendingDays.includes(WEEKDAYS[(date.day() + 6) % 7]) && !mailing.daysOff.includes(asDay(date));

/** The first day an email can still go out: today, or later when today's sending is over (its blocker says until when). */
const firstDay = (mailing: AirportMailing) => {
  const opens = mailing.blockers.find((blocker) => blocker.code === "outside_window")?.until;
  const today = dayjs().startOf("day");
  return opens ? later(today, dayjs(opens).startOf("day")) : today;
};

/** The day an email due on `date` goes out: that day, or the first one possible when it has passed, or the next day with sending. */
const sendingDay = (mailing: AirportMailing, date: Dayjs) => {
  let day = later(date.startOf("day"), firstDay(mailing));
  // Each day off moves it by one day at most, and every week has a sending day.
  for (let tries = mailing.daysOff.length + 7; tries > 0 && !isSendingDay(mailing, day); tries -= 1) day = day.add(1, "day");
  return day;
};

export type NextEmailChange = Pick<MailingUpdateBody, "nextSendOn" | "reminderDaysOverride">;

/**
 * The popup behind the next email's Change button: the day of a planned request (PyServices B114), and the airport's
 * reminders (B116), each by days or on a calendar. A reminder's date is only another view of its days, counted from the
 * email before it; the next email's date is the one that is fixed, and is saved apart from the list.
 */
const NextEmailModal = ({
  mailing,
  onSave,
  onClose,
}: {
  mailing: AirportMailing;
  onSave: (change: NextEmailChange, reason: string, lockVersion: number) => Promise<void>;
  onClose: () => void;
}) => {
  const [opened] = useState(mailing); // shown and saved as it was when the popup opened
  const saved = opened.nextSendManual ? asDay(dayjs(opened.nextSendDueAt)) : null;
  const [day, setDay] = useState(saved); // the next email's fixed day; null: automatic
  const [custom, setCustom] = useState(opened.reminderDaysOverride !== null);
  const [ownWaits, setOwnWaits] = useState(opened.reminderDaysOverride ?? opened.reminderDaysDefault);

  const waits = custom ? ownWaits : opened.reminderDaysDefault;
  const sent = opened.remindersSentAt;
  const isRequest = opened.nextSendKind === "request";
  const kind = opened.nextSendKind && nextEmailLabel(opened).toLowerCase();
  /** The next email's place in the list, when it is a reminder. */
  const nextRow = opened.remindersCountFrom && sent.length < waits.length ? sent.length : null;
  // "Keep sending reminders": the planned one is past the end of the list, so it has no row.
  const pastTheList =
    opened.nextSendKind === "reminder" &&
    nextRow === null &&
    sent.length >= (opened.reminderDaysOverride ?? opened.reminderDaysDefault).length &&
    waits.length > 0;
  const askedAtTop = isRequest || pastTheList;
  const automaticDay = opened.nextSendDueAt && !opened.nextSendManual ? sendingDay(opened, dayjs(opened.nextSendDueAt)) : null;

  // Each reminder's date, from the one before it (or the request); null while that is not known.
  let before = isRequest ? (day ? dayjs(day) : automaticDay) : opened.remindersCountFrom ? dayjs(opened.remindersCountFrom) : null;
  const rows = waits.map((wait, index) => {
    if (index < sent.length) return { before: null, date: null };
    const row = {
      before,
      date: before && (index === nextRow && day ? dayjs(day) : sendingDay(opened, before.add(wait, "day"))),
    };
    before = row.date;
    return row;
  });

  const changeWaits = (next: number[]) => {
    if (nextRow !== null && next[nextRow] !== waits[nextRow]) setDay(null); // typed days replace a fixed day
    setOwnWaits(next);
  };
  const pickRow = (index: number, from: Dayjs, date: Dayjs) => {
    if (custom) {
      const wait = date.startOf("day").diff(from.startOf("day"), "day");
      setOwnWaits(ownWaits.map((other, position) => (position === index ? wait : other)));
    }
    if (index === nextRow) setDay(asDay(date));
  };

  const nextDay = askedAtTop || nextRow !== null ? day : null;
  const override = custom ? ownWaits : null;
  const change: NextEmailChange = {
    ...(nextDay !== saved && { nextSendOn: nextDay }),
    ...(JSON.stringify(override) !== JSON.stringify(opened.reminderDaysOverride) && { reminderDaysOverride: override }),
  };

  const picker = (label: string, value: Dayjs | null, first: Dayjs, last: Dayjs, onPick: (date: Dayjs) => void, disabled = false) => (
    <DatePicker
      format="D MMM YYYY"
      allowClear={false}
      value={value}
      disabled={disabled}
      disabledDate={(date) => date.isBefore(first, "day") || date.isAfter(last, "day") || !isSendingDay(opened, date)}
      onChange={(date) => date && onPick(date)}
      aria-label={label}
    />
  );
  const today = dayjs();
  const first = firstDay(opened);

  return (
    <ActionModal
      title={kind === "revalidation" ? "Next Revalidation Email" : kind ? "Next email" : "Reminders"}
      reason="optional"
      width={560}
      okDisabled={!Object.keys(change).length}
      onSubmit={(reason) => onSave(change, reason, opened.lockVersion)}
      onClose={onClose}
    >
      {askedAtTop && (
        <div className="flex flex-col gap-2.5 pb-3">
          <div className="text-sm text-slate-600">When should the next {kind} go out?</div>
          <Radio.Group
            value={day !== null}
            onChange={(event) => setDay(event.target.value ? (saved ?? asDay(automaticDay ?? sendingDay(opened, today))) : null)}
            className="!flex flex-col gap-2.5"
          >
            <Radio value={false}>Automatic, from Settings</Radio>
            <Radio value={true}>
              <span className="inline-flex items-center gap-2">
                On
                {picker(
                  "Day of the next email",
                  day ? dayjs(day) : null,
                  first,
                  today.add(MAX_DAYS_AHEAD, "day"),
                  (date) => setDay(asDay(date)),
                  day === null,
                )}
              </span>
            </Radio>
          </Radio.Group>
          {day !== null && (
            <div className="text-xs text-slate-500">For this {kind} only. It goes out when sending starts that day.</div>
          )}
        </div>
      )}

      <div className={`flex flex-col gap-3 pb-2 ${askedAtTop ? "border-t border-slate-200 pt-3" : ""}`}>
        {kind && <div className="text-sm font-medium text-slate-700">Reminders</div>}
        <Radio.Group value={custom} onChange={(event) => setCustom(event.target.value)} className="!flex flex-col gap-2.5">
          <Radio value={false}>Default from Settings</Radio>
          <Radio value={true}>Custom for this airport</Radio>
        </Radio.Group>
        {custom && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-slate-600">Reminders per request</span>
            <ReminderCount value={ownWaits} max={MAX_REMINDERS} disabled={false} onChange={changeWaits} />
          </div>
        )}
        <ReminderScheduleEditor
          value={waits}
          min={1}
          max={MAX_WAIT_DAYS}
          disabled={!custom}
          onChange={changeWaits}
          sentLabels={sent.map((at) => (at ? `Sent ${formatDate(at)}` : "Not sent"))}
          extra={(index) => {
            const { before: from, date } = rows[index];
            if (!from || !date) return null;
            if (!custom && index !== nextRow) return <span className="text-sm text-slate-500">on {formatDate(date.valueOf())}</span>;
            return (
              <span className="inline-flex items-center gap-2 text-sm text-slate-600">
                or on
                {picker(
                  `Date of reminder ${index + 1}`,
                  date,
                  later(from.add(1, "day"), first),
                  custom ? from.add(MAX_WAIT_DAYS, "day") : today.add(MAX_DAYS_AHEAD, "day"),
                  (picked) => pickRow(index, from, picked),
                )}
              </span>
            );
          }}
        />
        {nextRow !== null && day !== null && (
          <div className="text-xs text-slate-500">
            Reminder {nextRow + 1} goes out on the day set by hand, this time only.
            <Button type="link" size="small" className="!px-1.5 !text-xs" onClick={() => setDay(null)}>
              Back to automatic
            </Button>
          </div>
        )}
        {sent.length > 0 && nextRow === null && !pastTheList && opened.remindersCountFrom && (
          <div className="text-xs text-slate-500">No more automatic reminders go out for this request.</div>
        )}
        {custom && <div className="text-xs text-slate-500">The days are kept for this airport's later requests too.</div>}
      </div>
    </ActionModal>
  );
};

export default NextEmailModal;
