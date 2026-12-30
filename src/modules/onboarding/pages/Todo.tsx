import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Alert, Card, Spin } from "antd";
import { CircleCheck, ClipboardCheck, Inbox, MailCheck, MailWarning, MailX } from "lucide-react";
import { useCan } from "../access";
import Surface from "../components/Surface";
import WorkCards, { type WorkGroup } from "../components/WorkCards";
import { loadErrorText } from "../format";
import { dashboardQuery } from "../queries/dashboard";
import { useTodo, type TodoGroup } from "../todo";

const LOOKS: Record<TodoGroup["key"], Pick<WorkGroup, "icon" | "color">> = {
  review: { icon: ClipboardCheck, color: "work" },
  replies: { icon: Inbox, color: "work" },
  approvals: { icon: MailCheck, color: "work" },
  unsent: { icon: MailX, color: "problem" },
  airports: { icon: MailWarning, color: "problem" },
};

/** All work waiting for a person, one row each (B123). The numbers are on the Dashboard. */
const Todo = () => {
  const can = useCan();
  const { groups, count, loading, error: todoError } = useTodo(true);
  const { data: dashboard, error: dashboardError } = useQuery(dashboardQuery());
  const error = todoError ?? loadErrorText(dashboardError);
  const cards = groups.map(({ action, permission, ...group }): WorkGroup => ({
    ...group,
    ...LOOKS[group.key],
    items: group.items.map((item) => ({ ...item, action: can(permission) ? (item.action ?? action) : "Open" })),
  }));

  return (
    <div className="p-4 md:p-6">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight text-slate-800">To do</h1>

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
        ) : count > 0 || error ? (
          <WorkCards groups={cards} />
        ) : (
          <Card>
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <CircleCheck className="h-10 w-10 text-green-600" aria-hidden="true" />
              <div className="font-medium text-slate-800">You're all caught up</div>
              <div className="text-sm text-slate-500">New answers, replies and problems show up here by themselves.</div>
            </div>
          </Card>
        )}
      </Surface>
    </div>
  );
};

export default Todo;
