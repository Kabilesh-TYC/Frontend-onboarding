import { Button, Input } from "antd";
import { Landmark } from "lucide-react";
import type { VendorBank } from "../types";
import type { BankDraft, BankEdit } from "../vendors";

const FIELDS: { field: keyof BankDraft; label: string; maxLength: number }[] = [
  { field: "accountHolder", label: "Account holder", maxLength: 200 },
  { field: "accountNumber", label: "Account number", maxLength: 30 }, // room for spaces and dashes, which are dropped
  { field: "ifsc", label: "IFSC", maxLength: 11 },
  { field: "bankBranch", label: "Bank and branch (optional)", maxLength: 200 },
];
const EMPTY: BankDraft = { accountHolder: "", accountNumber: "", ifsc: "", bankBranch: "" };

const LinkButton = ({ children, onClick }: { children: string; onClick: () => void }) => (
  <Button type="link" size="small" className="!px-0" onClick={onClick}>
    {children}
  </Button>
);

/**
 * The bank details under a vendor's row in the form. Saved ones are shown masked and only replaced as a whole, so a full
 * number is never loaded here; Remove takes effect on Save.
 */
const VendorBankFields = ({
  saved,
  edit,
  canEdit,
  onChange,
}: {
  saved: VendorBank | null;
  edit: BankEdit;
  /** `bank.reveal`, which changing bank details needs too. */
  canEdit: boolean;
  onChange: (edit: BankEdit) => void;
}) => {
  if (edit)
    return (
      <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200">
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-600">{saved ? "New bank details" : "Bank details"}</span>
          <LinkButton onClick={() => onChange(undefined)}>{saved ? "Keep the saved ones" : "Cancel"}</LinkButton>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {FIELDS.map(({ field, label, maxLength }) => (
            <label key={field} className="block">
              <span className="mb-1 block text-xs text-slate-500">{label}</span>
              <Input
                autoComplete="off"
                maxLength={maxLength}
                value={edit[field]}
                onChange={(event) => onChange({ ...edit, [field]: event.target.value })}
              />
            </label>
          ))}
        </div>
      </div>
    );

  if (!saved)
    return canEdit ? (
      <Button
        type="link"
        size="small"
        className="mt-1 !px-0"
        icon={<Landmark className="h-3.5 w-3.5" aria-hidden="true" />}
        onClick={() => onChange(EMPTY)}
      >
        Add bank details
      </Button>
    ) : null;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
      <Landmark className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
      {edit === null ? (
        <>
          <span>The bank details are removed when you save.</span>
          <LinkButton onClick={() => onChange(undefined)}>Undo</LinkButton>
        </>
      ) : (
        <>
          <span>{[saved.accountHolder, saved.accountNumber, saved.ifsc, saved.bankBranch].filter(Boolean).join(" · ")}</span>
          {canEdit && (
            <>
              <LinkButton onClick={() => onChange(EMPTY)}>Replace</LinkButton>
              <LinkButton onClick={() => onChange(null)}>Remove</LinkButton>
            </>
          )}
        </>
      )}
    </div>
  );
};

export default VendorBankFields;
