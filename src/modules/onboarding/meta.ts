import { useQuery } from "@tanstack/react-query";
import { loadErrorText } from "./format";
import { metaQuery } from "./queries/meta";
import type { BankAccountMasked, Meta, MetaQuestion, Option } from "./types";

/** The fixed lists of GET /onboarding/meta (queries/meta.ts); `meta` is null until they arrive. */
export const useMeta = (): { meta: Meta | null; metaError: string | null } => {
  const { data, error } = useQuery(metaQuery());
  return { meta: data ?? null, metaError: loadErrorText(error) };
};

/** The label of a value in a meta option list, or the value itself. */
export const optionLabel = (options: Option[] | undefined, value: string): string =>
  options?.find((option) => option.value === value)?.label ?? value;

/** The stored answer's label from GET /meta, e.g. "Specific slot format required". */
export const answerLabel = (meta: Meta | null, key: string): string =>
  meta?.answerKeys.find((item) => item.key === key)?.label ?? valueLabel(key);

/** A bank account's purpose from GET /meta, with "(2)" from the second account of a purpose on. */
export const purposeLabel = (meta: Meta | null, account: BankAccountMasked): string =>
  `${optionLabel(meta?.bankPurposes, account.purpose)}${account.position > 1 ? ` (${account.position})` : ""}`;

/** "awaiting_approval" → "Awaiting approval" (the §5.4 rule for labels without a fixed text). */
export const valueLabel = (value: string): string => {
  const text = value.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** "1.1 Slot format (Yes/No, attach if specific)" → "Slot format": a question's short label without its number and answer hint. */
export const questionTitle = (question: MetaQuestion): string =>
  question.shortLabel.replace(/^\d+(\.\d+)*\s+/, "").replace(/\s*\([^)]*[/,&][^)]*\)$/, "");

/** The title of the question with this key (`questionTitle`), or the key in words until meta has arrived. */
export const questionLabel = (meta: Meta | null, key: string): string => {
  const question = meta?.questions.find((item) => item.key === key);
  return question ? questionTitle(question) : valueLabel(key);
};

/** The question a file belongs to: "Slot format", a bank question's as "Cheque · AAI & ANS charges". */
export const fileQuestionLabel = (meta: Meta | null, key: string): string =>
  questionLabel(meta, key).replace(/^Bank details for /, "Cheque · ");
