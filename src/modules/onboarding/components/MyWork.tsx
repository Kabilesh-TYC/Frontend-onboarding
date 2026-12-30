import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Card, Select, Spin } from "antd";
import dayjs from "dayjs";
import { ClipboardCheck, Inbox, Plane, Send } from "lucide-react";
import { useCan } from "../access";
import { airportLabel } from "../airportSearch";
import { loadErrorText } from "../format";
import { MY_WORK_TEXT } from "../historyLabels";
import { valueLabel } from "../meta";
import { myWorkQuery } from "../queries/history";
import { relatedPath } from "../relatedPath";
import type { MyWork as MyWorkData, MyWorkItem } from "../types";
import HistoryHeader, { type HistorySection } from "./HistoryHeader";
import Surface from "./Surface";
import WorkCards, { type WorkGroup } from "./WorkCards";

const PERIODS = [
  { value: 1, label: "Today" },
  { value: 7, label: "Last 7 days" },
  { value: 30, label: "Last 30 days" },
];

const LOOKS: Record<MyWorkData["groups"][number]["key"], Pick<WorkGroup, "title" | "icon">> = {
  review: { title: "Answers you reviewed", icon: ClipboardCheck },
  emails: { title: "Emails you handled", icon: Send },
  replies: { title: "Replies you handled", icon: Inbox },
  airports: { title: "Airports and contacts you changed", icon: Plane },
};

/** The page of the record; a changed contact opens the airport at its recipients. Without a page, the airports. */
const pageOf = ({ target, what }: MyWorkItem, canImport: boolean): string => {
  const path = target && relatedPath(target, canImport);
  if (!path) return "/onboarding/airports";
  return what.startsWith("contact_") ? `${path}#recipients` : path;
};

/** "Confirmed as version 1", "Started request 2: “Asked by phone”". */
const detailOf = ({ what, number, reason }: MyWorkItem): string => {
  const text = MY_WORK_TEXT[what] ?? valueLabel(what);
  return `${text}${number === null ? "" : ` ${number}`}${reason ? `: “${reason}”` : ""}`;
};

const titleOf = ({ airport, target }: MyWorkItem): string =>
  airport ? airportLabel(airport) : target?.type === "import" ? "Excel import" : "No airport";

/**
 * History's "What you did" (B127): To do in reverse, the signed-in person's finished work in cards, newest first, each
 * row opening the record. Everyone's changes are in the other sections.
 */
const MyWork = ({ onSectionChange }: { onSectionChange: (section: HistorySection) => void }) => {
  const canImport = useCan()("import.upload");
  const [days, setDays] = useState(7);
  const { data, error: loadError } = useQuery(myWorkQuery(dayjs().subtract(days - 1, "day").format("YYYY-MM-DD")));
  const error = loadErrorText(loadError);
  const cards = (data?.groups ?? [])
    .filter((group) => group.total > 0)
    .map(({ key, total, items }): WorkGroup => ({
      key,
      ...LOOKS[key],
      color: "done",
      total,
      exactTime: true,
      items: items.map((item) => ({
        key: item.id,
        title: titleOf(item),
        detail: detailOf(item),
        at: item.occurredAt,
        to: pageOf(item, canImport),
        action: "Open",
      })),
    }));

  return (
    <div className="p-4 md:p-6">
      <HistoryHeader section="mine" onSectionChange={onSectionChange}>
        <Select<number> aria-label="Period" className="w-36" value={days} onChange={setDays} options={PERIODS} />
      </HistoryHeader>
      {error && <Alert type="error" showIcon message={error} className="!mb-4" />}
      <Surface>
        {cards.length > 0 ? (
          <WorkCards groups={cards} />
        ) : data ? (
          <Card>
            <div className="py-8 text-center text-slate-500">Nothing done in this period.</div>
          </Card>
        ) : (
          !error && (
            <div className="flex justify-center p-12">
              <Spin />
            </div>
          )
        )}
      </Surface>
    </div>
  );
};

export default MyWork;
