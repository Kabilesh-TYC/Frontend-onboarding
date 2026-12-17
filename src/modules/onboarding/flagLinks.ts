import type { AnswerSetFlags } from "./types";

type FlagKey = keyof AnswerSetFlags;

/** The sections of the answer-set page a flag points to (ids on AnswerSetDetail's cards). */
export const ANSWER_SET_SECTIONS = {
  answers: "answers",
  contacts: "contacts",
  bankAccounts: "bank-accounts",
  review: "review",
  /** Not a card: the first low-confidence row, in the answers or the contacts. */
  toCheck: "to-check",
} as const;

/**
 * Where each flag of an answer set is dealt with: a section of its page (`#…`), the bank notices page, or AI usage
 * (only with `ai_spend.view`).
 */
export const answerSetFlagLinks = (answerSetId: string, canAiUsage: boolean): Partial<Record<FlagKey, string>> => {
  const page = `/onboarding/answer-sets/${answerSetId}`;
  return {
    bankWarnings: `${page}#${ANSWER_SET_SECTIONS.bankAccounts}`,
    bankValidationPending: `${page}#${ANSWER_SET_SECTIONS.bankAccounts}`,
    lowConfidenceFields: `${page}#${ANSWER_SET_SECTIONS.toCheck}`,
    dataChangedSinceArrival: `${page}#${ANSWER_SET_SECTIONS.review}`,
    bankNoticeAwaitingApproval: "/onboarding/bank-notices",
    ...(canAiUsage ? { aiSkippedBudget: "/onboarding/ai-usage" } : {}),
  };
};
