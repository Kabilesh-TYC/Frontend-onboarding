import { useNavigate } from "react-router-dom";
import { Button, Tag } from "antd";
import type { AnswerSetFlags } from "../types";

type FlagKey = keyof AnswerSetFlags;

/** antd preset colours shared by Tag and Button (`color` + `variant`). */
type FlagColor = "red" | "orange" | "purple" | "blue" | "gold" | "default";

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/**
 * AnswerSetFlags (PRD API §4.5) as tags in plain words; `none` is shown for a clean set when given. With `links`, a
 * flag is a small outlined button in its colour (tinted on hover) that opens where it is dealt with
 * (answerSetFlagLinks); the click does not reach a clickable row. Flags without a link stay plain tags.
 */
const FlagTags = ({
  flags,
  none,
  links,
}: {
  flags: AnswerSetFlags;
  none?: string;
  links?: Partial<Record<FlagKey, string>>;
}) => {
  const navigate = useNavigate();
  const items: { key: FlagKey; color: FlagColor; text: string }[] = [];
  if (flags.bankWarnings > 0)
    items.push({ key: "bankWarnings", color: "red", text: plural(flags.bankWarnings, "bank warning", "bank warnings") });
  if (flags.lowConfidenceFields > 0)
    items.push({
      key: "lowConfidenceFields",
      color: "orange",
      text: plural(flags.lowConfidenceFields, "answer to check", "answers to check"),
    });
  if (flags.dataChangedSinceArrival)
    items.push({ key: "dataChangedSinceArrival", color: "purple", text: "Airport data changed since" });
  if (flags.bankValidationPending > 0)
    items.push({
      key: "bankValidationPending",
      color: "blue",
      text: plural(flags.bankValidationPending, "bank check running", "bank checks running"),
    });
  if (flags.bankNoticeAwaitingApproval)
    items.push({ key: "bankNoticeAwaitingApproval", color: "gold", text: "Bank notice to approve" });
  if (flags.aiSkippedBudget) items.push({ key: "aiSkippedBudget", color: "default", text: "AI skipped: budget used up" });
  if (flags.submittedByUnknown) items.push({ key: "submittedByUnknown", color: "orange", text: "Sender not a contact" });

  if (!items.length) return none ? <span className="text-xs text-slate-400">{none}</span> : null;

  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {items.map((item) => {
        const to = links?.[item.key];
        return to ? (
          <Button
            key={item.key}
            size="small"
            color={item.color}
            variant="outlined"
            className="shadow-sm"
            onClick={(event) => {
              event.stopPropagation();
              navigate(to);
            }}
          >
            {item.text}
          </Button>
        ) : (
          <Tag key={item.key} color={item.color === "default" ? undefined : item.color} className="!m-0">
            {item.text}
          </Tag>
        );
      })}
    </span>
  );
};

export default FlagTags;
