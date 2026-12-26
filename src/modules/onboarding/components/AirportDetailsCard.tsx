import { Link } from "react-router-dom";
import { Button, Card } from "antd";
import { ArrowRight, CircleCheck, CircleMinus, Clock, FileCheck, History, MailCheck, MailX, MapPin, type LucideIcon } from "lucide-react";
import { formatDateTime } from "../format";
import { answerStatusLabel } from "../labels";
import type { Airport, AnswerSet } from "../types";
import { tagTone } from "../tones";
import { CARD_BODY } from "../tones";
import { Fact, LinkPanel, LinkRow, StatusTile } from "./CardBits";

/** Answer statuses with their own icon; the rest (waiting on someone) get a clock. */
const ANSWER_ICONS: Record<string, LucideIcon> = { up_to_date: CircleCheck, never_asked: CircleMinus, not_contactable: MailX };

interface AirportDetailsCardProps {
  airport: Airport;
  /** The operator type's label (from meta). */
  operatorType: string;
  /** The current (confirmed) answers, once loaded; null while loading or when there are none. */
  currentAnswers: AnswerSet | null;
  /** The newest answer set when it waits for review. */
  waitingSetId: string | null;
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

/**
 * The airport at a glance: answer, email and active status as tiles (with the reason it can't be emailed), the facts in a
 * two-column grid, then the current answers (and any waiting for review), and who last changed it at the foot (unless
 * that was confirming those answers). Edit sits in the header, as on the Mailing card.
 */
const AirportDetailsCard = ({ airport, operatorType, currentAnswers, waitingSetId, onEdit, editDisabled }: AirportDetailsCardProps) => {
  const answer = answerStatusLabel(airport.answerStatus);
  // "Reachable" means the airport may be emailed and still has a working To address (`to` counts usable ones only).
  const noWorkingTo = airport.recipients.to === 0;
  const bounced = airport.recipients.bounced > 0;
  const updatedBy = airport.updatedBy?.name;
  // Confirming answers updates the airport too; when that is its last change, the answers panel already shows the time.
  const updateShown = formatDateTime(airport.updatedAt) !== formatDateTime(airport.currentAnswerSet?.confirmedAt);
  const editButton = onEdit && (
    <Button size="small" disabled={editDisabled} onClick={onEdit}>
      Edit
    </Button>
  );
  return (
    <Card title="Airport details" className="flex h-full flex-col" styles={{ body: CARD_BODY }} extra={editButton}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <StatusTile caption="Answers" value={answer.label} tone={tagTone(answer.color)} icon={ANSWER_ICONS[answer.value] ?? Clock} />
        {!airport.emailContactable ? (
          <StatusTile caption="Email" value="Can't email" tone="red" icon={MailX} />
        ) : noWorkingTo ? (
          <StatusTile caption="Email" value={bounced ? "Address bounced" : "No To address"} tone="red" icon={MailX} />
        ) : (
          <StatusTile caption="Email" value="Reachable" tone="green" icon={MailCheck} />
        )}
        {airport.isActive ? (
          <StatusTile caption="Status" value="Active" tone="green" icon={CircleCheck} />
        ) : (
          <StatusTile caption="Status" value="Inactive" tone="slate" icon={CircleMinus} />
        )}
      </div>
      {!airport.emailContactable && (
        <div className="mt-2 rounded-lg bg-red-50 px-3 py-1.5 text-xs text-red-700">
          Can't email{airport.notContactableReason ? `: ${airport.notContactableReason}` : " this airport"}
        </div>
      )}
      {airport.emailContactable && noWorkingTo && (
        <div className="mt-2 rounded-lg bg-red-50 px-3 py-1.5 text-xs text-red-700">
          {bounced
            ? "Emails to this airport are bouncing back: no To address works. Correct or replace it under Recipients."
            : "This airport has no To address to email. Add one under Recipients."}
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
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

      {/* Pinned to the card's foot, level with the Mailing card's emails panel beside it. */}
      <div className="mt-auto pt-5">
        <LinkPanel>
          {airport.currentAnswerSet ? (
            <LinkRow
              to={`/onboarding/answer-sets/${airport.currentAnswerSet.id}`}
              icon={FileCheck}
              caption="Current answers"
              value={`Version ${airport.currentAnswerSet.versionNumber} · confirmed ${formatDateTime(airport.currentAnswerSet.confirmedAt)}`}
              action="Open"
            />
          ) : (
            <LinkRow icon={FileCheck} caption="Current answers" value={<span className="font-normal text-slate-400">None confirmed yet</span>} />
          )}
          {waitingSetId && (
            <Link
              to={`/onboarding/answer-sets/${waitingSetId}`}
              className="group flex items-center justify-between gap-3 border-t border-amber-100 bg-amber-50 px-3 py-2 text-xs !text-amber-800 hover:bg-amber-100"
            >
              <span className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                New answers waiting for review
              </span>
              <span className="flex items-center gap-1 font-medium">
                Review <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>
          )}
        </LinkPanel>
        {updateShown && (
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
        )}
      </div>
    </Card>
  );
};

export default AirportDetailsCard;
