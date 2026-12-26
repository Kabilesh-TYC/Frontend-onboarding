import { Button, Card } from "antd";
import { History, MapPin } from "lucide-react";
import { formatDateTime } from "../format";
import type { Airport, AnswerSet } from "../types";
import { Fact } from "./CardBits";

interface AirportDetailsCardProps {
  airport: Airport;
  /** The operator type's label (from meta). */
  operatorType: string;
  /** The current (confirmed) answers, once loaded; null while loading or when there are none. */
  currentAnswers: AnswerSet | null;
  /** Opens the airport form; left out when the viewer can't edit the airport. */
  onEdit?: () => void;
  /** Edit waits for the form's options (meta) to load. */
  editDisabled?: boolean;
}

/**
 * ATC / SATCO from the airport's own reply (question 2.3), whatever its operator type: not applicable when it said so,
 * applicable when it gave an ATC or SATCO contact, otherwise not answered.
 */
const atcSatcoText = (airport: Airport, answers: AnswerSet | null) => {
  if (!airport.currentAnswerSet) return "Not answered yet";
  if (!answers) return "Loading…";
  if (answers.answers.some((answer) => answer.questionKey === "atc_satco_not_applicable" && answer.value === true))
    return "Not applicable";
  if (answers.contacts.some((contact) => contact.category === "atc" || contact.category === "satco")) return "Applicable";
  return "Not answered";
};

/** The facts we hold about the airport itself, with Edit in the header and who last changed it at the foot. */
const AirportDetailsCard = ({ airport, operatorType, currentAnswers, onEdit, editDisabled }: AirportDetailsCardProps) => {
  const updatedBy = airport.updatedBy?.name;
  const editButton = onEdit && (
    <Button size="small" disabled={editDisabled} onClick={onEdit}>
      Edit
    </Button>
  );
  return (
    <Card title="Airport details" extra={editButton}>
      <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        <Fact label="Operator">
          <span className="flex flex-wrap items-center gap-1.5">
            {airport.operatorName}
            <span className="rounded px-1.5 text-xs font-normal text-slate-600 ring-1 ring-slate-200">{operatorType}</span>
          </span>
        </Fact>
        <Fact label="Location">
          <span className="flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            {airport.city}, {airport.state}
          </span>
        </Fact>
        <Fact label="ATC / SATCO">{atcSatcoText(airport, currentAnswers)}</Fact>
      </div>

      <div className="mt-4 flex items-center gap-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Last updated <span className="text-slate-700">{formatDateTime(airport.updatedAt)}</span>
          {updatedBy && (
            <>
              {" "}by <span className="text-slate-700">{updatedBy}</span>
            </>
          )}
        </span>
      </div>
    </Card>
  );
};

export default AirportDetailsCard;
