import { useEffect, useState } from "react";
import pyservices from "../../pyservices/client";
import { errorText } from "./format";
import type { BankAccountMasked, Meta, MetaQuestion, Option } from "./types";

let cached: Promise<Meta> | null = null;

/** GET /onboarding/meta (§5.4), loaded once per tab; a failed load is retried by the next page that asks. */
const loadMeta = (): Promise<Meta> => {
  if (!cached) {
    const request = pyservices.get<Meta>("/onboarding/meta").then((response) => response.data);
    request.catch(() => {
      cached = null;
    });
    cached = request;
  }
  return cached;
};

export const useMeta = (): { meta: Meta | null; metaError: string | null } => {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    loadMeta()
      .then((data) => live && setMeta(data))
      .catch((err) => live && setMetaError(errorText(err)));
    return () => {
      live = false;
    };
  }, []);

  return { meta, metaError };
};

/** The label of a value in a meta option list, or the value itself. */
export const optionLabel = (options: Option[] | undefined, value: string): string =>
  options?.find((option) => option.value === value)?.label ?? value;

/** "1.1" and the stored answer's label from GET /meta, e.g. "Specific slot format required". */
export const answerLabel = (meta: Meta | null, key: string): { number: string | null; label: string } => {
  const answerKey = meta?.answerKeys.find((item) => item.key === key);
  const question = meta?.questions.find((item) => item.key === (answerKey?.question ?? key));
  return { number: question?.number ?? null, label: answerKey?.label ?? valueLabel(key) };
};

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
