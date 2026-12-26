import type { CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Spin } from "antd";
import { ChevronRight, CircleCheck, ClipboardCheck, ClipboardList, Inbox, Landmark, MailCheck, MailWarning, MailX, type LucideIcon } from "lucide-react";
import { useCan } from "../access";
import Surface from "../components/Surface";
import { useFillHeight } from "../fillHeight";
import { formatDateTime, loadErrorText, timeAgo } from "../format";
import { dashboardQuery } from "../queries/dashboard";
import { useTodo, type TodoGroup, type TodoItem } from "../todo";

/**
 * Each group's icon and colour: blue for everyday work, red for something that went wrong. The top edge and white
 * header are the airport page's (CARD_TOP_EDGE in surface.ts), set per card here because the colour differs.
 */
const WORK = { edge: "!border-t-brand-600", icon: "text-brand-700", count: "bg-brand-100 text-brand-900" };
const PROBLEM = { edge: "!border-t-red-600", icon: "text-red-600", count: "bg-red-100 text-red-800" };
const LOOKS: Record<TodoGroup["key"], { icon: LucideIcon; color: typeof WORK }> = {
  review: { icon: ClipboardCheck, color: WORK },
  replies: { icon: Inbox, color: WORK },
  approvals: { icon: MailCheck, color: WORK },
  unsent: { icon: MailX, color: PROBLEM },
  airports: { icon: MailWarning, color: PROBLEM },
};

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

/** One piece of work: the whole row opens the page where it is done. */
const TodoRow = ({ item, action }: { item: TodoItem; action: string }) => (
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
          {item.at && <span title={formatDateTime(item.at)}>{timeAgo(item.at)}</span>}
        </div>
      </div>
      <span className="flex w-20 shrink-0 items-center justify-end gap-1 text-sm font-medium text-brand-700">
        {action}
        <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </Link>
  </li>
);

/**
 * The least a card shrinks to, in rem: its header and five rows (3rem each, `md:h-12`), or all its rows when it has
 * fewer. The rest is reached by scrolling inside the card.
 */
const minCardHeight = (group: TodoGroup) => 3.125 + 3 * Math.min(group.items.length, 5);
const CARD_GAP = 1.25;

/** One kind of work. As tall as its rows when the window has room for them; on a phone five rows at most. */
const TodoCard = ({ group, fill }: { group: TodoGroup; fill: boolean }) => {
  const can = useCan();
  const { icon: Icon, color } = LOOKS[group.key];
  return (
    <Card
      title={
        <div className="flex min-h-11 items-center gap-2.5 py-2">
          <Icon className={`h-[18px] w-[18px] shrink-0 ${color.icon}`} aria-hidden="true" />
          <h2 className="flex min-w-0 items-center gap-2 whitespace-normal text-base font-semibold text-slate-900">
            {group.title}
            <span className={`rounded-full px-2 text-xs font-semibold leading-5 ${color.count}`}>{group.total}</span>
          </h2>
        </div>
      }
      className={`flex flex-col !border-t-[3px] ${color.edge}`}
      classNames={{ header: "!bg-white" }}
      style={fill ? { minHeight: `${minCardHeight(group)}rem` } : undefined}
      styles={{ header: { minHeight: 0, flexShrink: 0 }, body: { padding: 0, minHeight: 0, display: "flex", flexDirection: "column" } }}
    >
      <ul className="max-h-105 min-h-0 border-t border-slate-300 divide-y divide-slate-100 overflow-y-auto [scrollbar-gutter:stable] md:max-h-none" style={SCROLL_SHADOW}>
        {group.items.map((item) => (
          <TodoRow key={item.key} item={item} action={can(group.permission) ? (item.action ?? group.action) : "Open"} />
        ))}
      </ul>
      {group.allTo && group.total > group.items.length && (
        <div className="shrink-0 border-t border-slate-100 px-4 py-2 text-center text-sm">
          <Link to={group.allTo}>See all {group.total}</Link>
        </div>
      )}
    </Card>
  );
};

/** All work waiting for a person, one row each (B123). The numbers are on the Dashboard. */
const Todo = () => {
  const navigate = useNavigate();
  const can = useCan();
  const { groups, count, loading, error: todoError } = useTodo(true);
  const { data: dashboard, error: dashboardError } = useQuery(dashboardQuery());
  const error = todoError ?? loadErrorText(dashboardError);
  // The cards share the height left in the window, as the tables of the other pages do; undefined on a phone.
  const { ref: cards, height } = useFillHeight();
  const minHeight = groups.reduce((sum, group) => sum + minCardHeight(group), 0) + CARD_GAP * (groups.length - 1);

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-800">To do</h1>
          <div className="min-h-5 text-sm text-slate-500">
            {!loading && !error && count > 0 && `${count} ${count === 1 ? "thing is" : "things are"} waiting for someone.`}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={<ClipboardList className="h-4 w-4 !text-brand-700" aria-hidden="true" />} onClick={() => navigate("/onboarding/review")}>
            All answers
          </Button>
          <Button icon={<Landmark className="h-4 w-4 !text-brand-700" aria-hidden="true" />} onClick={() => navigate("/onboarding/bank-notices")}>
            All bank notices
          </Button>
        </div>
      </div>

      {error && <Alert type="error" showIcon message={error} className="!mb-4" />}
      {dashboard && !dashboard.mailing.enabled && (
        <Alert
          type="warning"
          showIcon
          message="Sending is switched off, so no email goes out."
          action={can("mailing.toggle") ? <Link to="/onboarding/settings">Open Settings</Link> : undefined}
          className="!mb-4"
        />
      )}

      <Surface>
        {loading ? (
          <div className="flex justify-center p-12">
            <Spin />
          </div>
        ) : groups.length > 0 ? (
          <div
            ref={cards}
            className="flex flex-col"
            style={{ gap: `${CARD_GAP}rem`, ...(height && { maxHeight: height, minHeight: `${minHeight}rem` }) }}
          >
            {groups.map((group) => (
              <TodoCard key={group.key} group={group} fill={height !== undefined} />
            ))}
          </div>
        ) : (
          !error && (
            <Card>
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <CircleCheck className="h-10 w-10 text-green-600" aria-hidden="true" />
                <div className="font-medium text-slate-800">All done</div>
                <div className="text-sm text-slate-500">New answers, replies and problems show up here by themselves.</div>
              </div>
            </Card>
          )
        )}
      </Surface>
    </div>
  );
};

export default Todo;
