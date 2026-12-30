import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { Card } from "antd";
import { ChevronRight, CircleCheck, type LucideIcon } from "lucide-react";
import { useFillHeight } from "../fillHeight";
import { formatDateTime, formatShortDateTime, timeAgo } from "../format";

/** One piece of work, waiting (To do) or done (History): what it is about, and the page it opens. */
export interface WorkItem {
  key: string;
  title: string;
  detail: string;
  at: string | null;
  to: string;
  /** The text of the row's button. */
  action: string;
}

/**
 * A card's colours: blue for everyday work, red for something that went wrong, green for what is done. The top edge
 * and white header are the airport page's (CARD_TOP_EDGE in surface.ts), set per card here because the colour differs.
 */
const WORK_COLORS = {
  work: { edge: "!border-t-brand-600", icon: "text-brand-700", count: "bg-brand-100 text-brand-900" },
  problem: { edge: "!border-t-red-600", icon: "text-red-600", count: "bg-red-100 text-red-800" },
  done: { edge: "!border-t-green-500", icon: "text-green-600", count: "bg-green-100 text-green-800" },
};

export interface WorkGroup {
  key: string;
  title: string;
  icon: LucideIcon;
  color: keyof typeof WORK_COLORS;
  /** All of them; `items` can hold fewer. A group with none is shown as caught up. */
  total: number;
  items: WorkItem[];
  /** Shows when each happened ("29 Dec, 10:03 pm") instead of how long ago. */
  exactTime?: boolean;
  /** The page with the full list, for when `items` holds fewer than `total`; without one the card says so. */
  allTo?: string;
}

/**
 * A soft shadow at the edge of a list that has more rows that way. The white layers move with the rows and cover the
 * shadow once the end is reached (`local`), the shadows stay in place (`scroll`) and leave out the 8px kept for the scrollbar
 * (scrollbars.css).
 */
const SCROLL_SHADOW: CSSProperties = {
  background: [
    "linear-gradient(#fff 40%, transparent) top / 100% 32px no-repeat local",
    "linear-gradient(transparent, #fff 60%) bottom / 100% 32px no-repeat local",
    "linear-gradient(rgb(15 23 42 / 0.12), transparent) top left / calc(100% - 8px) 10px no-repeat scroll",
    "linear-gradient(transparent, rgb(15 23 42 / 0.12)) bottom left / calc(100% - 8px) 10px no-repeat scroll",
  ].join(", "),
};

/** One piece of work: the whole row opens its page. */
const WorkRow = ({ item, exactTime }: { item: WorkItem; exactTime?: boolean }) => (
  <li className="h-21 md:h-12">
    <Link to={item.to} className="group flex h-full items-center gap-4 px-4 transition-colors hover:bg-brand-50 sm:px-6">
      <div className="min-w-0 flex-1 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_7rem] md:items-center md:gap-6">
        <div className="truncate font-medium text-slate-800" title={item.title}>
          {item.title}
        </div>
        <div className="truncate text-sm text-slate-500" title={item.detail}>
          {item.detail}
        </div>
        <div className="text-xs text-slate-500 md:text-right">
          {item.at && <span title={formatDateTime(item.at)}>{exactTime ? formatShortDateTime(item.at) : timeAgo(item.at)}</span>}
        </div>
      </div>
      <span className="flex w-20 shrink-0 items-center justify-end gap-1 text-sm font-medium text-brand-700">
        {item.action}
        <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </Link>
  </li>
);

/**
 * The least a card shrinks to, in rem: its header and five rows (3rem each, `md:h-12`), or all its rows when it has
 * fewer. The rest is reached by scrolling inside the card.
 */
const minCardHeight = (group: WorkGroup) => 3.125 + 3 * Math.min(group.items.length, 5);
const CARD_GAP = 1.25;

/** One kind of work. As tall as its rows when the window has room for them; on a phone five rows at most. */
const WorkCard = ({ group, fill }: { group: WorkGroup; fill: boolean }) => {
  const done = group.total === 0;
  const { icon: Icon } = group;
  const color = WORK_COLORS[done ? "done" : group.color];
  return (
    <Card
      title={
        <div className="flex min-h-11 items-center gap-2.5 py-2">
          <Icon className={`h-[18px] w-[18px] shrink-0 ${color.icon}`} aria-hidden="true" />
          <h2 className="flex min-w-0 items-center gap-2 whitespace-normal text-base font-semibold text-slate-900">
            {group.title}
            {!done && <span className={`rounded-full px-2 text-xs font-semibold leading-5 ${color.count}`}>{group.total}</span>}
          </h2>
          {done && (
            <span className="ml-auto flex shrink-0 items-center gap-1.5 text-sm font-medium text-green-700">
              <CircleCheck className="h-4 w-4" aria-hidden="true" />
              All caught up
            </span>
          )}
        </div>
      }
      className={`flex flex-col !border-t-[3px] ${color.edge}`}
      classNames={{ header: "!bg-white" }}
      style={fill ? { minHeight: `${minCardHeight(group)}rem` } : undefined}
      styles={{ header: { minHeight: 0, flexShrink: 0 }, body: { padding: 0, minHeight: 0, display: "flex", flexDirection: "column" } }}
    >
      {!done && (
        <ul className="max-h-105 min-h-0 border-t border-slate-300 divide-y divide-slate-100 overflow-y-auto [scrollbar-gutter:stable] md:max-h-none" style={SCROLL_SHADOW}>
          {group.items.map((item) => (
            <WorkRow key={item.key} item={item} exactTime={group.exactTime} />
          ))}
        </ul>
      )}
      {group.total > group.items.length && (
        <div className="shrink-0 border-t border-slate-100 px-4 py-2 text-center text-sm text-slate-500">
          {group.allTo ? <Link to={group.allTo}>See all {group.total}</Link> : `The newest ${group.items.length} of ${group.total}`}
        </div>
      )}
    </Card>
  );
};

/** The cards of To do and of History's "What you did", sharing the height left in the window (as the tables of the other
 * pages do); on a phone the page scrolls. */
const WorkCards = ({ groups }: { groups: WorkGroup[] }) => {
  const { ref, height } = useFillHeight();
  const minHeight = groups.reduce((sum, group) => sum + minCardHeight(group), 0) + CARD_GAP * (groups.length - 1);
  return (
    <div
      ref={ref}
      className="flex flex-col"
      style={{ gap: `${CARD_GAP}rem`, ...(height && { maxHeight: height, minHeight: `${minHeight}rem` }) }}
    >
      {groups.map((group) => (
        <WorkCard key={group.key} group={group} fill={height !== undefined} />
      ))}
    </div>
  );
};

export default WorkCards;
