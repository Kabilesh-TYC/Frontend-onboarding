import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { TONES, type Tone } from "../tones";

/** The pieces the airport page's overview cards are built from: tinted tiles and chips, and facts with a label above. */

/**
 * A status at a glance: a small caption over an icon and its value, tinted by what it means. On phones the tiles stack,
 * each one line with the caption at the left.
 */
export const StatusTile = ({ caption, value, tone, icon: Icon }: { caption: string; value: ReactNode; tone: Tone; icon: LucideIcon }) => (
  <div className={`flex min-w-0 items-center justify-between gap-3 rounded-lg px-3 py-2 ring-1 sm:block ${TONES[tone]}`}>
    <div className="text-xs opacity-80">{caption}</div>
    <div className="flex items-start gap-1.5 text-sm font-medium leading-5 sm:mt-0.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0">{value}</span>
    </div>
  </div>
);

/** A small tinted label, e.g. one reason mailing is held. */
export const Chip = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ${TONES[tone]}`}>{children}</span>
);

/** A fact with its label above it. */
export const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0">
    <div className="text-xs text-slate-500">{label}</div>
    <div className="mt-0.5 text-sm font-medium text-slate-800">{children}</div>
  </div>
);

/** A bordered box at the foot of a card, holding one or more rows. */
export const LinkPanel = ({ children }: { children: ReactNode }) => (
  <div className="overflow-hidden rounded-lg ring-1 ring-slate-200">{children}</div>
);

/**
 * One row of a LinkPanel: an icon, a caption over its value, and at the right either an action that opens it (with `to`)
 * or a `control` that changes it (a button or a switch). Every row has the same two-line shape, so the panels at the foot
 * of side-by-side cards match.
 */
export const LinkRow = ({
  to,
  icon: Icon,
  caption,
  value,
  action,
  control,
}: {
  to?: string;
  icon: LucideIcon;
  caption: string;
  value: ReactNode;
  action?: string;
  control?: ReactNode;
}) => {
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-2.5">
        <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block text-xs text-slate-500">{caption}</span>
          <span className="block text-sm font-medium text-slate-800">{value}</span>
        </span>
      </span>
      {to && action && (
        <span className="flex shrink-0 items-center gap-1 text-sm text-brand-600">
          {action} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      )}
      {control && <span className="shrink-0">{control}</span>}
    </>
  );
  const row = "flex items-center justify-between gap-3 px-3 py-2.5";
  return to ? (
    <Link to={to} className={`group ${row} hover:bg-brand-50`}>
      {body}
    </Link>
  ) : (
    <div className={row}>{body}</div>
  );
};
