import type { ReactNode } from "react";
import { Card } from "antd";
import { ANSWER_SET_SECTIONS } from "../flagLinks";
import { filesOf } from "../format";
import type { AnswerSet, Meta, MetaQuestion } from "../types";
import { AttachmentList, BankRevealHint } from "./AnswerSections";
import { Chip } from "./CardBits";
import BankCarousel from "./BankCarousel";
import { SectionReview } from "./ReviewCorrections";

/**
 * The answer set page's content as the email's four sections (B82): each section's answers, contacts, bank accounts
 * and attachments, with the comparison and, while in review, the corrections (ReviewCorrections), as four stacked
 * cards. Each card shows how many of its parts changed against the current answers and how many need checking (low
 * confidence, bank warnings).
 */

/** Bank check statuses that need a look (as the bank table's warning rows). */
const BANK_WARNINGS = ["invalid", "name_mismatch", "error"];

type Slice = {
  number: number;
  title: string;
  questions: MetaQuestion[];
  categories: string[];
  purposes: string[];
  /** The set with only this section's parts, its comparison too. */
  set: AnswerSet;
  changed: number;
  toCheck: number;
};

const sliceOf = (answerSet: AnswerSet, meta: Meta, section: Meta["sections"][number]): Slice => {
  const questions = meta.questions.filter((question) => question.section === section.number);
  const keys = new Set(questions.flatMap((question) => [question.key, ...question.answerKeys]));
  const categories = questions.flatMap((question) => question.contactCategories);
  const purposes = questions.flatMap((question) => (question.bankPurpose ? [question.bankPurpose] : []));
  const comparison = answerSet.comparison;
  const set: AnswerSet = {
    ...answerSet,
    answers: answerSet.answers.filter((answer) => keys.has(answer.questionKey)),
    contacts: answerSet.contacts.filter((contact) => categories.includes(contact.category)),
    bankAccounts: answerSet.bankAccounts.filter((account) => purposes.includes(account.purpose)),
    attachments: filesOf(answerSet).filter((file) => file.questionKey !== null && keys.has(file.questionKey)),
    comparison: comparison && {
      ...comparison,
      answers: comparison.answers.filter((row) => keys.has(row.questionKey)),
      contacts: comparison.contacts.filter((row) => categories.includes(row.category)),
      bankAccounts: comparison.bankAccounts.filter((row) => purposes.includes(row.purpose)),
    },
  };
  const changed =
    (set.comparison?.answers.filter((row) => row.changed).length ?? 0) +
    (set.comparison?.contacts.filter((row) => row.changed).length ?? 0) +
    (set.comparison?.bankAccounts.filter((row) => row.changedFields.length > 0 || row.sameAccount === false).length ?? 0);
  const toCheck =
    set.answers.filter((answer) => answer.confidence === "low").length +
    categories.filter((category) => answerSet.contactMeta[category]?.confidence === "low").length +
    set.bankAccounts.filter((account) => BANK_WARNINGS.includes(account.validation.status)).length;
  return { ...section, questions, categories, purposes, set, changed, toCheck };
};

const SubTitle = ({ children, extra }: { children: ReactNode; extra?: ReactNode }) => (
  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
    <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">{children}</h3>
    {extra}
  </div>
);

/** "2 changed", "1 to check": a section's counts, beside its title. */
const Counts = ({ slice }: { slice: Slice }) => (
  <span className="inline-flex gap-1.5">
    {slice.changed > 0 && <Chip tone="blue">{slice.changed} changed</Chip>}
    {slice.toCheck > 0 && <Chip tone="orange">{slice.toCheck} to check</Chip>}
  </span>
);

interface SectionsProps {
  answerSet: AnswerSet;
  meta: Meta | null;
  /** In review with `answers.review`: the corrections. */
  correcting: boolean;
  canReveal: boolean;
  onSaved: () => Promise<void> | void;
}

const SectionBody = ({ slice, meta, correcting, canReveal, onSaved }: { slice: Slice } & Omit<SectionsProps, "answerSet">) => {
  const { set } = slice;
  // A bank question's files are on its account cards when it has an account; the rest are listed.
  const onCards = new Set(
    slice.questions
      .filter((question) => question.bankPurpose && set.bankAccounts.some((account) => account.purpose === question.bankPurpose))
      .map((question) => question.key),
  );
  const otherFiles = set.attachments.filter((file) => file.questionKey !== null && !onCards.has(file.questionKey));
  return (
    <div className="space-y-6">
      {(set.answers.length > 0 || slice.categories.length > 0) && (
        <SectionReview answerSet={set} meta={meta} questions={slice.questions} correcting={correcting} onSaved={onSaved} />
      )}
      {slice.purposes.length > 0 && (
        <div>
          <SubTitle extra={<BankRevealHint canReveal={canReveal} />}>Bank accounts</SubTitle>
          <BankCarousel
            title={slice.title}
            groups={slice.questions
              .filter((question) => question.bankPurpose)
              .map((question) => ({
                question,
                accounts: set.bankAccounts.filter((account) => account.purpose === question.bankPurpose),
                files: set.attachments.filter((file) => file.questionKey === question.key),
              }))}
            canReveal={canReveal}
            comparison={set.comparison ?? null}
          />
        </div>
      )}
      {otherFiles.length > 0 && (
        <div>
          <SubTitle>Attachments</SubTitle>
          <AttachmentList attachments={otherFiles} meta={meta} canReveal={canReveal} />
        </div>
      )}
      {!set.answers.length && !slice.categories.length && !slice.purposes.length && !otherFiles.length && (
        <div className="text-sm text-slate-500">Nothing in this section.</div>
      )}
    </div>
  );
};

const AnswerSetSections = ({ answerSet, meta, correcting, canReveal, onSaved }: SectionsProps) => {
  const slices = meta ? meta.sections.map((section) => sliceOf(answerSet, meta, section)) : [];
  const bankSection = slices.find((slice) => slice.purposes.length > 0)?.number;
  // Files of an email reply belong to no question, so to no section.
  const inSections = new Set(slices.flatMap((slice) => slice.set.attachments.map((file) => file.id)));
  const looseFiles = meta ? answerSet.attachments.filter((file) => !inSections.has(file.id)) : [];
  return (
    <>
      {slices.map((slice) => (
        <Card
          key={slice.number}
          // The bank flag links (#bank-accounts) land on the banking section.
          id={slice.number === bankSection ? ANSWER_SET_SECTIONS.bankAccounts : `section-${slice.number}`}
          title={slice.title}
          extra={<Counts slice={slice} />}
          className="scroll-mt-4"
        >
          <SectionBody slice={slice} meta={meta} correcting={correcting} canReveal={canReveal} onSaved={onSaved} />
        </Card>
      ))}
      {looseFiles.length > 0 && (
        <Card title="Attachments">
          <AttachmentList attachments={looseFiles} meta={meta} canReveal={canReveal} />
        </Card>
      )}
    </>
  );
};

export default AnswerSetSections;
