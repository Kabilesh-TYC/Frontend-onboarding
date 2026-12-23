import { textOrNull } from "./format";
import type { VendorBankInput, VendorCategory } from "./types";

/** B107: the three lists of third-party vendors, in this order, with the names the card and its form show. */
export const VENDOR_LISTS: { category: VendorCategory; title: string }[] = [
  { category: "gha", title: "Approved GHA" },
  { category: "catering", title: "Approved Catering Providers" },
  { category: "mro", title: "Approved MRO" },
];

/** As PyServices (`MAX_PER_CATEGORY`, the form's organisation lists). */
export const VENDORS_PER_LIST = 10;

/** A vendor's bank details as typed (PyServices B118). */
export type BankDraft = Record<keyof VendorBankInput, string>;
/** What the form does with them on Save: add or replace, remove (null), or leave them as they are (undefined). */
export type BankEdit = BankDraft | null | undefined;

/** The API's rules (`normalize_account_number`, `normalize_ifsc`). */
const ACCOUNT_NUMBER = /^[A-Z0-9]{1,20}$/i;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/i;

const isBlank = (draft: BankDraft) => Object.values(draft).every((value) => !value.trim());

/** Whether Save sends anything: boxes opened and left blank change nothing. */
export const bankEdited = (edit: BankEdit): boolean => edit === null || (edit !== undefined && !isBlank(edit));

/** The `bank` key of the row for PATCH /airports/{id}/vendors; left out when nothing changes. */
export const bankBody = (edit: BankEdit): { bank?: VendorBankInput | null } => {
  if (edit === undefined || !bankEdited(edit)) return {};
  return {
    bank: edit && {
      accountHolder: edit.accountHolder.trim(),
      accountNumber: edit.accountNumber.trim(),
      ifsc: edit.ifsc.trim(),
      bankBranch: textOrNull(edit.bankBranch),
    },
  };
};

export const bankProblem = (edit: BankEdit): string | null => {
  if (!edit || isBlank(edit)) return null;
  if (!edit.accountHolder.trim()) return "Enter the account holder's name.";
  if (!ACCOUNT_NUMBER.test(edit.accountNumber.replace(/[\s-]/g, ""))) return "Enter a valid account number, up to 20 digits or letters.";
  if (!IFSC.test(edit.ifsc.trim())) return "Enter a valid IFSC, for example SBIN0001234.";
  return null;
};
