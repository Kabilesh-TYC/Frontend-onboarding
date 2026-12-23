import { useState } from "react";
import { Alert, Button, Input } from "antd";
import { Plus, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { errorText, isStale, textOrNull } from "../format";
import type { Vendor, VendorCategory } from "../types";
import { bankBody, bankEdited, bankProblem, VENDOR_LISTS, VENDORS_PER_LIST, type BankEdit } from "../vendors";
import VendorBankFields from "./VendorBankFields";

/** The checks of PATCH /airports/{id}/vendors (B107), made here first so most mistakes never reach the server. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Phones are Indian numbers: "+91" is fixed in front of the box, which takes the 10 digits only. */
const PHONE_DIGITS = 10;
const digitsOf = (value: string) => value.replace(/\D/g, "");
/** The 10 digits as stored: "+91 98745 63210". */
const phoneOf = (digits: string) => `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
/** A stored phone back to its 10 digits (the last 10, so "+91 …" and "0…" both come back as typed). */
const phoneDigits = (phone: string | null) => digitsOf(phone ?? "").slice(-PHONE_DIGITS);

interface Row {
  key: string;
  id?: string;
  lockVersion?: number;
  category: VendorCategory;
  organizationName: string;
  contactPerson: string;
  email: string;
  /** The 10 digits after "+91" (stored as "+91 98745 63210"). */
  phone: string;
  /** What Save does with the bank details (B118); left out: nothing. */
  bank?: BankEdit;
}

const FIELDS = ["organizationName", "contactPerson", "email", "phone"] as const;

let nextKey = 0;
const newRow = (category: VendorCategory): Row => ({
  key: `new-${nextKey++}`,
  category,
  organizationName: "",
  contactPerson: "",
  email: "",
  phone: "",
});
const rowOf = (vendor: Vendor): Row => ({
  key: vendor.id,
  id: vendor.id,
  lockVersion: vendor.lockVersion,
  category: vendor.category,
  organizationName: vendor.organizationName,
  contactPerson: vendor.contactPerson ?? "",
  email: vendor.email ?? "",
  phone: phoneDigits(vendor.phone),
});

const isBlank = (row: Row) => FIELDS.every((field) => !row[field].trim()) && !bankEdited(row.bank);

const problemOf = (row: Row): string | null => {
  if (!row.organizationName.trim()) return "Enter the organisation's name.";
  if (!row.email.trim() && !row.phone.trim()) return "Enter an email ID or a phone number.";
  if (row.email.trim() && !EMAIL.test(row.email.trim())) return "Enter a valid email ID.";
  if (row.phone && row.phone.length !== PHONE_DIGITS) return "Enter the 10-digit phone number.";
  return bankProblem(row.bank);
};

const valuesOf = (row: Row) => ({
  category: row.category,
  organizationName: row.organizationName.trim(),
  contactPerson: textOrNull(row.contactPerson),
  email: textOrNull(row.email),
  phone: row.phone ? phoneOf(row.phone) : null,
  ...bankBody(row.bank),
});

const sameAs = (row: Row, vendor: Vendor) => {
  const values = valuesOf(row);
  return (
    values.organizationName === vendor.organizationName &&
    values.contactPerson === vendor.contactPerson &&
    values.email === vendor.email &&
    values.phone === vendor.phone &&
    !bankEdited(row.bank)
  );
};

interface VendorsEditorProps {
  airportId: string;
  /** The vendors when Edit was pressed; the form starts from them. */
  vendors: Vendor[];
  /** `bank.reveal`: needed to change bank details, and to remove a vendor that has them (B118). */
  canEditBank: boolean;
  onClose: () => void;
  /** After a save, or after a 409 `stale` (the vendors are loaded again). */
  onSaved: () => void;
}

/**
 * B107: edits the airport's third-party vendors in place, inside their card, laid out like the form's "Authorized Ground Support Partners" (a list
 * per type, a row per organisation, "+ Add organization"). Saves only what changed: new and edited rows, and the
 * removed ones, each edited or removed row with the version it was opened with; rows someone else added meanwhile
 * are left as they are.
 */
const VendorsEditor = ({ airportId, vendors, canEditBank, onClose, onSaved }: VendorsEditorProps) => {
  // Each list opens with a row to type in: an empty list gets one blank row (left blank, it is not saved).
  const [rows, setRows] = useState<Row[]>(() => [
    ...vendors.map(rowOf),
    ...VENDOR_LISTS.filter(({ category }) => !vendors.some((vendor) => vendor.category === category)).map(
      ({ category }) => newRow(category),
    ),
  ]);
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const update = (key: string, field: (typeof FIELDS)[number], value: string) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
  const updateBank = (key: string, bank: BankEdit) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, bank } : row)));
  const bankOf = (row: Row) => vendors.find((vendor) => vendor.id === row.id)?.bank ?? null;
  const remove = (key: string) => setRows((current) => current.filter((row) => row.key !== key));
  const add = (category: VendorCategory) => setRows((current) => [...current, newRow(category)]);

  const kept = rows.filter((row) => row.id || !isBlank(row)); // an untouched new row is dropped, not an error
  const problems = new Map(kept.map((row) => [row.key, problemOf(row)]));

  const save = async () => {
    setShowProblems(true);
    if ([...problems.values()].some(Boolean)) return;
    const byId = new Map(vendors.map((vendor) => [vendor.id, vendor]));
    const changed = kept.filter((row) => !row.id || !sameAs(row, byId.get(row.id)!));
    const keptIds = new Set(kept.map((row) => row.id));
    const removed = vendors.filter((vendor) => !keptIds.has(vendor.id));
    if (!changed.length && !removed.length) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await pyservices.patch(`/onboarding/airports/${airportId}/vendors`, {
        rows: changed.map((row) => ({
          ...(row.id ? { id: row.id, lockVersion: row.lockVersion } : {}),
          ...valuesOf(row),
        })),
        removed: removed.map((vendor) => ({ id: vendor.id, lockVersion: vendor.lockVersion })),
      });
      toast.success("Third-party vendors saved.");
      onSaved();
      onClose();
    } catch (err) {
      if (isStale(err)) {
        toast.error("Someone else changed these vendors. The current list is loaded; make your changes again.");
        onSaved();
        onClose();
      } else {
        setError(errorText(err));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {error && <Alert className="!mb-4" type="error" showIcon message={error} />}
      <div className="space-y-6">
        {VENDOR_LISTS.map(({ category, title }) => {
          const listRows = rows.filter((row) => row.category === category);
          return (
            <fieldset key={category} className="space-y-2">
              <legend className="mb-2 text-sm font-semibold text-slate-800">{title}</legend>
              {listRows.length > 0 && (
                <div
                  className="hidden grid-cols-[1.3fr_1fr_1.3fr_1fr_2rem] gap-2 text-xs font-medium text-slate-500 md:grid"
                  aria-hidden="true"
                >
                  <span>Organization name</span>
                  <span>Contact person</span>
                  <span>Email ID</span>
                  <span>Phone number</span>
                  <span />
                </div>
              )}
              {listRows.map((row) => {
                const problem = showProblems ? problems.get(row.key) : null;
                return (
                  <div key={row.key}>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-[1.3fr_1fr_1.3fr_1fr_2rem]">
                      <Input
                        aria-label="Organization name"
                        placeholder="Organization name"
                        maxLength={200}
                        value={row.organizationName}
                        status={problem && !row.organizationName.trim() ? "error" : undefined}
                        onChange={(event) => update(row.key, "organizationName", event.target.value)}
                      />
                      <Input
                        aria-label="Contact person"
                        placeholder="Contact person"
                        maxLength={150}
                        value={row.contactPerson}
                        onChange={(event) => update(row.key, "contactPerson", event.target.value)}
                      />
                      <Input
                        aria-label="Email ID"
                        type="email"
                        placeholder="name@example.com"
                        maxLength={254}
                        value={row.email}
                        onChange={(event) => update(row.key, "email", event.target.value)}
                      />
                      <Input
                        aria-label="Phone number"
                        type="tel"
                        placeholder="9874563210"
                        addonBefore="+91"
                        inputMode="numeric"
                        value={row.phone}
                        onChange={(event) =>
                          update(row.key, "phone", digitsOf(event.target.value).slice(0, PHONE_DIGITS))
                        }
                      />
                      <Button
                        type="text"
                        aria-label="Remove organization"
                        title={bankOf(row) && !canEditBank ? "Removing it needs the permission to show full bank details" : "Remove"}
                        disabled={bankOf(row) !== null && !canEditBank}
                        icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => remove(row.key)}
                      />
                    </div>
                    <VendorBankFields
                      saved={bankOf(row)}
                      edit={row.bank}
                      canEdit={canEditBank}
                      onChange={(bank) => updateBank(row.key, bank)}
                    />
                    {problem && <div className="mt-1 text-xs text-red-600">{problem}</div>}
                  </div>
                );
              })}
              <Button
                className="!rounded-full"
                icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                disabled={listRows.length >= VENDORS_PER_LIST}
                onClick={() => add(category)}
              >
                Add organization
              </Button>
            </fieldset>
          );
        })}
      </div>
      <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="primary" onClick={save} loading={saving}>
          Save
        </Button>
      </div>
    </div>
  );
};

export default VendorsEditor;
