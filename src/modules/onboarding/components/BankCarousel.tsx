import { Fragment, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Receipt } from "lucide-react";
import { formatDateTime } from "../format";
import { VALIDATION_STATUSES, labelOf } from "../labels";
import { questionTitle } from "../meta";
import { tagTone, type Tone } from "../tones";
import type { Attachment, BankAccountMasked, Comparison, MetaQuestion } from "../types";
import { Chip } from "./CardBits";
import { FileTile } from "./FilePreview";
import QuestionTitle from "./QuestionTitle";
import RevealValue, { type RevealField } from "./RevealValue";

/**
 * Bank accounts as cards shown one at a time, with ‹ › beside them and a dot per card under them (B80): the airport
 * page's Airport information and the answer set page's banking section (B82) both use it. A card per account in the
 * email's order, each with its question (and which account, when it has more than one), the bank check, the fields
 * masked (each revealable with `bank.reveal`, B53), the other airports using it, and its cancelled cheque (the
 * attachment's `bankPosition`, B78; one without a position, or for an account not in the set, on the question's first
 * card). A bank question with no account is a card saying "Not answered".
 *
 * With `comparison` (the answer set page) a card also says how the account compares with the current answers (same
 * account, different account, new), marks its changed fields, names an accepted name mismatch, and is tinted red when
 * its bank check failed (blue while it runs).
 */

/** One bank question with its accounts and its files. */
export type BankGroup = { question: MetaQuestion; accounts: BankAccountMasked[]; files: Attachment[] };

type Compared = Comparison["bankAccounts"][number];

// §4.5: the bank check statuses that need a look, and those still running.
const WARNING = ["invalid", "name_mismatch", "error"];
const PENDING = ["queued", "pending"];

/** "Same account", "Different account" or "New" against the current answers; nothing when there is nothing to compare. */
const comparedChip = (compared: Compared | undefined): { text: string; tone: Tone } | null => {
  if (!compared) return null;
  if (compared.sameAccount === true) return { text: "Same account", tone: "green" };
  if (compared.sameAccount === false) return { text: "Different account", tone: "orange" };
  return compared.changedFields.length ? { text: "New", tone: "blue" } : null;
};

/** One bank field: its label above its value, masked ones with the eye; a "changed" mark against the current answers. */
const BankField = ({ label, changed = false, children }: { label: string; changed?: boolean; children: ReactNode }) => (
  <div className="min-w-0">
    <div className="flex items-center gap-1.5 text-xs text-slate-500">
      {label}
      {changed && <span className="rounded bg-brand-50 px-1 text-[10px] font-medium uppercase tracking-wide text-brand-700">changed</span>}
    </div>
    <div className="mt-1 flex min-w-0 text-[15px] text-slate-800">{children}</div>
  </div>
);

const BankCard = ({
  question,
  account,
  numbered,
  cheques,
  canReveal,
  review,
  compared,
}: {
  question: MetaQuestion;
  account: BankAccountMasked;
  numbered: boolean;
  cheques: Attachment[];
  canReveal: boolean;
  /** The answer set page: the comparison, the changed fields and the warning tint. */
  review: boolean;
  compared: Compared | undefined;
}) => {
  const check = labelOf(VALIDATION_STATUSES, account.validation.status);
  const comparedTag = review ? comparedChip(compared) : null;
  const changed = (field: string) => review && (compared?.changedFields.includes(field) ?? false);
  const tint = !review
    ? "bg-white ring-slate-200"
    : WARNING.includes(account.validation.status)
      ? "bg-red-50/40 ring-red-200"
      : PENDING.includes(account.validation.status)
        ? "bg-brand-50/40 ring-brand-200"
        : "bg-white ring-slate-200";
  const reveal = (field: RevealField) => (
    <RevealValue key={`${account.id}-${field}`} path={`/onboarding/bank-accounts/${account.id}`} field={field} masked={account[field]} canReveal={canReveal} />
  );
  return (
    <article className={`flex min-h-[20rem] flex-col rounded-lg ring-1 ${tint}`}>
      <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
        <div className="min-w-0">
          <h4 className="text-sm font-medium text-slate-800">
            <QuestionTitle question={question} />
          </h4>
          {numbered && <div className="mt-0.5 text-xs text-slate-500">Account {account.position}</div>}
        </div>
        <span className="inline-flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {account.validation.nameMatchScore !== null && (
            <span className="text-xs text-slate-500">Name match {account.validation.nameMatchScore}%</span>
          )}
          {comparedTag && <Chip tone={comparedTag.tone}>{comparedTag.text}</Chip>}
          <Chip tone={tagTone(check.color)}>{check.label}</Chip>
        </span>
      </header>
      <div className="grid grid-cols-1 content-start gap-x-10 gap-y-6 px-6 py-6 sm:grid-cols-2 lg:grid-cols-3">
        <BankField label="Account holder" changed={changed("accountHolder")}>
          {reveal("accountHolder")}
        </BankField>
        <BankField label="Bank and branch" changed={changed("bankBranch")}>
          {account.bankBranch ?? "—"}
        </BankField>
        <BankField label="Billing email" changed={changed("billingEmail")}>
          {reveal("billingEmail")}
        </BankField>
        <BankField label="Account number" changed={changed("accountNumber")}>
          {reveal("accountNumber")}
        </BankField>
        <BankField label="IFSC" changed={changed("ifsc")}>
          {reveal("ifsc")}
        </BankField>
        {account.feeDescription && (
          <BankField label="Fee" changed={changed("feeDescription")}>
            {account.feeDescription}
          </BankField>
        )}
        {account.alsoUsedBy.length > 0 && (
          <BankField label="Also used by">
            <span className="flex flex-wrap gap-x-2">
              {account.alsoUsedBy.map((other) => (
                <Link key={other.answerSetId} to={`/onboarding/answer-sets/${other.answerSetId}`}>
                  {other.icaoCode}
                </Link>
              ))}
            </span>
          </BankField>
        )}
      </div>
      {review && account.validation.mismatchAck && (
        <div className="px-6 pb-4 text-xs text-slate-500">
          Name mismatch accepted by {account.validation.mismatchAck.by.name ?? "an admin"},{" "}
          {formatDateTime(account.validation.mismatchAck.at)}
        </div>
      )}
      {/* The cheque: its label on the left, the file across the rest. */}
      <footer className="mt-auto grid grid-cols-1 items-center gap-x-6 gap-y-2 rounded-b-lg border-t border-slate-100 bg-slate-50 px-6 py-4 sm:grid-cols-[13rem_minmax(0,1fr)]">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white text-slate-500 ring-1 ring-slate-200" aria-hidden="true">
            <Receipt className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-medium text-slate-800">Cancelled cheque</div>
            <div className="text-xs text-slate-500">Proof of this account</div>
          </div>
        </div>
        {cheques.length ? (
          <div className="min-w-0 space-y-2">
            {cheques.map((file) => (
              <FileTile key={file.id} file={file} allowed={canReveal} wide />
            ))}
          </div>
        ) : (
          <div className="text-sm text-slate-400">None attached</div>
        )}
      </footer>
    </article>
  );
};

/** A round arrow button beside the bank card. */
const SlideButton = ({ direction, disabled, onClick }: { direction: "previous" | "next"; disabled: boolean; onClick: () => void }) => {
  const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={direction === "previous" ? "Previous account" : "Next account"}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-slate-600 shadow-sm ring-1 ring-slate-200 transition-colors hover:bg-slate-50 hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white disabled:hover:text-slate-600"
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
};

const BankCarousel = ({
  title,
  groups,
  canReveal,
  comparison,
}: {
  title: string;
  groups: BankGroup[];
  canReveal: boolean;
  /** Given (even null): the answer set page's review details. */
  comparison?: Comparison | null;
}) => {
  const [index, setIndex] = useState(0);
  const review = comparison !== undefined;
  const slides = groups.flatMap(({ question, accounts, files }) =>
    accounts.length
      ? [...accounts]
          .sort((a, b) => a.position - b.position)
          .map((account, position, sorted) => ({
            key: account.id,
            label: accounts.length > 1 ? `${questionTitle(question)}, account ${account.position}` : questionTitle(question),
            card: (
              <BankCard
                question={question}
                account={account}
                numbered={accounts.length > 1}
                // Its own cheques; one without a position, or for an account not in the set, on the first card.
                cheques={files.filter(
                  (file) =>
                    file.bankPosition === account.position ||
                    (position === 0 && !sorted.some((other) => other.position === file.bankPosition)),
                )}
                canReveal={canReveal}
                review={review}
                compared={comparison?.bankAccounts.find((row) => row.purpose === account.purpose && row.position === account.position)}
              />
            ),
          }))
      : [
          {
            key: question.key,
            label: questionTitle(question),
            card: (
              <article className="min-h-[20rem] rounded-lg px-6 py-4 ring-1 ring-slate-200">
                <h4 className="text-sm font-medium text-slate-800">
                  <QuestionTitle question={question} />
                </h4>
                <div className="mt-1 text-sm italic text-slate-400">Not answered</div>
              </article>
            ),
          },
        ],
  );
  if (!slides.length) return null;
  const at = Math.min(index, slides.length - 1);
  return (
    <section aria-label={title} aria-roledescription="carousel">
      <div className="flex items-center gap-3">
        <SlideButton direction="previous" disabled={at === 0} onClick={() => setIndex(at - 1)} />
        <div className="min-w-0 flex-1" aria-live="polite" aria-label={`${at + 1} of ${slides.length}: ${slides[at].label}`}>
          {/* Keyed by the account: each card is its own component, so a value revealed on one card is never kept
              when moving to the next (it is dropped with its card). */}
          <Fragment key={slides[at].key}>{slides[at].card}</Fragment>
        </div>
        <SlideButton direction="next" disabled={at === slides.length - 1} onClick={() => setIndex(at + 1)} />
      </div>
      {slides.length > 1 && (
        <div className="mt-3 flex items-center justify-center gap-1.5">
          {slides.map((slide, slideIndex) => (
            <button
              key={slide.key}
              type="button"
              onClick={() => setIndex(slideIndex)}
              aria-label={`Show ${slide.label}`}
              aria-current={slideIndex === at}
              title={slide.label}
              className={`h-1.5 rounded-full transition-all ${slideIndex === at ? "w-5 bg-brand-600" : "w-1.5 bg-slate-300 hover:bg-slate-400"}`}
            />
          ))}
        </div>
      )}
    </section>
  );
};

export default BankCarousel;
