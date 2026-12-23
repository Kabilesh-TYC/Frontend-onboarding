import { useRef, useState, type ReactNode } from "react";
import { InputNumber } from "antd";

/** Days of the first reminder added to an empty list. */
const FIRST_WAIT = 2;

/** The list with `count` entries: removed from the end, or added there with the last entry's days. */
const resize = (waits: number[], count: number): number[] => [
  ...waits.slice(0, count),
  ...Array<number>(Math.max(0, count - waits.length)).fill(waits[waits.length - 1] ?? FIRST_WAIT),
];

/**
 * How many reminders there are: the length of the `reminders.schedule_days` list. A typed number counts on Enter or on
 * leaving the box, so typing "10" does not pass through 1 and drop the other waits.
 */
export const ReminderCount = ({
  value,
  max,
  disabled,
  onChange,
}: {
  value: number[];
  max?: number;
  disabled: boolean;
  onChange: (next: number[]) => void;
}) => {
  const [typed, setTyped] = useState<number | null>(); // undefined: not being edited, null: emptied
  const latest = useRef<number | null | undefined>(undefined); // `typed` within the event that also commits it

  const type = (next: number | null | undefined) => {
    latest.current = next;
    setTyped(next);
  };
  const commit = () => {
    const count = latest.current;
    type(undefined);
    if (typeof count === "number" && count !== value.length) onChange(resize(value, count));
  };

  return (
    // The blur is caught here, after the box itself has brought a number out of range back into it.
    <div onBlur={commit}>
      <InputNumber
        aria-label="Reminders per request"
        style={{ width: 260 }}
        value={typed === undefined ? value.length : typed}
        min={0}
        max={max}
        precision={0}
        addonAfter="reminders"
        disabled={disabled}
        onChange={type}
        onStep={commit}
        onPressEnter={commit}
      />
    </div>
  );
};

/**
 * A list of reminder waits, of the `reminders.schedule_days` setting or an airport's own: one days box per reminder. On
 * the airport page `extra` adds to each row, and the reminders already sent (`sentLabels`) are text.
 */
const ReminderScheduleEditor = ({
  value,
  min,
  max,
  disabled,
  onChange,
  sentLabels = [],
  extra,
}: {
  value: number[];
  min?: number;
  max?: number;
  disabled: boolean;
  onChange: (next: number[]) => void;
  sentLabels?: string[];
  extra?: (index: number) => ReactNode;
}) => {
  if (!value.length) return <span className="text-sm text-slate-500">No reminders are sent.</span>;
  return (
    <div className="grid gap-2">
      {value.map((days, index) => (
        <div key={index} className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-3">
            <span className="w-24 text-sm text-slate-600">Reminder {index + 1}</span>
            {index < sentLabels.length ? (
              <span className="text-sm text-slate-500">{sentLabels[index]}</span>
            ) : (
              <InputNumber
                style={{ width: 160 }}
                value={days}
                min={min}
                max={max}
                precision={0}
                addonAfter="days"
                disabled={disabled}
                onChange={(next) => {
                  if (next !== null) onChange(value.map((other, position) => (position === index ? next : other)));
                }}
              />
            )}
          </label>
          {extra?.(index)}
        </div>
      ))}
    </div>
  );
};

export default ReminderScheduleEditor;
