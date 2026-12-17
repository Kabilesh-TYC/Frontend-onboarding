import { Tag } from "antd";
import { ANSWER_SOURCES } from "../labels";
import { valueLabel } from "../meta";
import type { Attachment, Meta } from "../types";
import { FileTile } from "./FilePreview";
import StatusTag from "./StatusTag";

/**
 * Shared parts of the answer set page (PRD API §4.5, §4.7): the low-confidence row class,
 * the bank reveal note, the "Compared with current" and "Captured by" tags, and the attachment tiles. The answer set
 * page's sections (B82) are in AnswerSetSections, ReviewCorrections and BankCarousel.
 */

/** The class of a low-confidence answer or contact row (and the #to-check scroll target). */
export const LOW_CONFIDENCE_ROW = "bg-orange-50";

/** The note next to the bank accounts. */
export const BankRevealHint = ({ canReveal }: { canReveal: boolean }) => (
  <span className="text-xs text-slate-500">
    {canReveal
      ? "Values are masked. Use the eye to show one; each view is recorded in the history."
      : "Values are masked."}
  </span>
);

/** The question a bank purpose or attachment belongs to, as "Bank details for AAI & ANS charges" (the short label
 * without its question number). */
const questionShortLabel = (meta: Meta | null, key: string): string => {
  const shortLabel = meta?.questions.find((question) => question.key === key)?.shortLabel;
  // Without its number and its answer hint ("(Yes/No, attach if specific)").
  return shortLabel ? shortLabel.replace(/^\d+(\.\d+)*\s+/, "").replace(/\s*\([^)]*[/,&][^)]*\)$/, "") : valueLabel(key);
};

/** "Compared with current": New (nothing current), Changed, or Unchanged; nothing when neither side has a value. */
export const ChangeTag = ({ changed, hadCurrent, hasReceived }: { changed: boolean | undefined; hadCurrent: boolean; hasReceived: boolean }) => {
  if (changed) return <Tag color="blue">{hadCurrent ? "Changed" : "New"}</Tag>;
  if (hasReceived || hadCurrent) return <Tag>Unchanged</Tag>;
  return <span className="text-slate-400">—</span>;
};

/** "Captured by": how the value was read (rules, AI, web form…), with "Please check" when the parser was unsure. */
export const CapturedBy = ({ source, lowConfidence }: { source: string | null | undefined; lowConfidence: boolean }) =>
  source || lowConfidence ? (
    <span className="inline-flex flex-wrap gap-1">
      {source && <StatusTag list={ANSWER_SOURCES} value={source} />}
      {lowConfidence && <Tag color="orange">Please check</Tag>}
    </span>
  ) : (
    <span className="text-slate-400">—</span>
  );

/**
 * The attachments as file tiles (FilePreview), two to a row on wide screens: kind, size and the question each belongs to,
 * scan status, Preview and Download. A bank question's file (a cheque) opens only with `bank.reveal` (§13.2).
 */
export const AttachmentList = ({
  attachments,
  meta,
  canReveal,
}: {
  attachments: Attachment[];
  meta: Meta | null;
  canReveal: boolean;
}) => (
  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
    {attachments.map((attachment) => {
      const bankFile = Boolean(meta?.questions.find((question) => question.key === attachment.questionKey)?.bankPurpose);
      return (
        <FileTile
          key={attachment.id}
          file={attachment}
          allowed={!bankFile || canReveal}
          wide
          // A cheque's question without the "Bank details for" every one of them starts with.
          note={attachment.questionKey ? questionShortLabel(meta, attachment.questionKey).replace(/^Bank details for /, "Cheque · ") : undefined}
        />
      );
    })}
  </div>
);
