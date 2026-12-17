import { useState, type ReactNode } from "react";
import { Input, Select } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { isStale, STALE_FORM_MESSAGE, textOrNull } from "../format";
import type { Option, Recipient, RecipientCreateBody, RecipientCreated, RecipientUpdateBody } from "../types";
import ActionModal from "./ActionModal";

interface RecipientFormModalProps {
  /** The airport to add to (§8.2), or the recipient to edit (§8.3). */
  target: { airportId: string } | { recipient: Recipient };
  designations: Option[];
  mailRoles: Option[];
  /** `airport_mailing.edit`: show the mail role when adding (left out otherwise). */
  canSetMailRole: boolean;
  /** The 201 of §8.2 (its `warnings` included). */
  onCreated: (recipient: RecipientCreated) => void;
  /** The 200 of §8.3. */
  onUpdated: (recipient: Recipient) => void;
  /** Adding: the email to start with (B102: "Add as contact" from an answer set's unknown sender). */
  initialEmail?: string;
  /** Runs after every attempt (the page reloads the airport and its recipients; §8.8 may change the mailing). */
  onDone: () => Promise<void>;
  onClose: () => void;
}

const PHONE = /^\+?[0-9 ()-]{6,19}$/; // §3.1 (≤ 20 characters in total)

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block text-sm">
    {label}
    {children}
  </label>
);

/**
 * PRD API §8.2 POST /airports/{id}/recipients and §8.3 PATCH /recipients/{id} (`airports.edit`). Editing sends only the
 * changed fields with the recipient's `lockVersion` and an optional reason; the email cannot change.
 */
const RecipientFormModal = ({
  target,
  designations,
  mailRoles,
  canSetMailRole,
  onCreated,
  onUpdated,
  initialEmail,
  onDone,
  onClose,
}: RecipientFormModalProps) => {
  const recipient = "recipient" in target ? target.recipient : null;
  const [name, setName] = useState(recipient?.name ?? "");
  const [designation, setDesignation] = useState<Recipient["designation"] | undefined>(recipient?.designation);
  const [designationOther, setDesignationOther] = useState(recipient?.designationOther ?? "");
  const [email, setEmail] = useState(initialEmail ?? "");
  const [phone, setPhone] = useState(recipient?.phone ?? "");
  const [mailRole, setMailRole] = useState<Recipient["mailRole"] | undefined>(undefined);

  const phoneText = textOrNull(phone);
  const otherText = textOrNull(designationOther);
  const phoneInvalid = phoneText !== null && !PHONE.test(phoneText);

  const changes: Omit<RecipientUpdateBody, "lockVersion" | "reason"> = {};
  if (recipient) {
    if (textOrNull(name) !== recipient.name) changes.name = textOrNull(name);
    if (designation && designation !== recipient.designation) changes.designation = designation;
    if (designation === "other" && otherText !== recipient.designationOther) changes.designationOther = otherText;
    // Leaving "other" clears its text, so it does not come back if the designation is set to "other" again.
    if (designation !== "other" && recipient.designation === "other" && recipient.designationOther !== null) {
      changes.designationOther = null;
    }
    if (phoneText !== recipient.phone) changes.phone = phoneText;
  }

  const invalid =
    !designation || (designation === "other" && otherText === null) || phoneInvalid || (!recipient && !email.trim());

  const submit = async (reason: string) => {
    try {
      if (recipient) {
        const body: RecipientUpdateBody = { lockVersion: recipient.lockVersion, ...changes };
        if (reason) body.reason = reason;
        const { data } = await pyservices.patch<Recipient>(`/onboarding/recipients/${recipient.id}`, body);
        onUpdated(data);
      } else if (designation && "airportId" in target) {
        const body: RecipientCreateBody = {
          name: textOrNull(name),
          designation,
          designationOther: designation === "other" ? otherText : null,
          email: email.trim(),
          phone: phoneText,
        };
        if (canSetMailRole && mailRole) body.mailRole = mailRole;
        const { data } = await pyservices.post<RecipientCreated>(
          `/onboarding/airports/${target.airportId}/recipients`,
          body
        );
        onCreated(data);
      }
    } catch (err) {
      if (!isStale(err)) throw err;
      // Returning closes the modal (never re-submitted against the reloaded recipient).
      toast.error(STALE_FORM_MESSAGE);
    } finally {
      await onDone();
    }
  };

  return (
    <ActionModal
      title={recipient ? `Edit ${recipient.email}` : "Add recipient"}
      okText={recipient ? "Save" : "Add"}
      reason={recipient ? "optional" : "none"}
      okDisabled={invalid || (recipient !== null && Object.keys(changes).length === 0)}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field label="Email">
        {recipient ? (
          <Input value={recipient.email} disabled />
        ) : (
          <Input type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
        )}
      </Field>
      <Field label="Name (optional)">
        <Input maxLength={150} value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <Field label="Designation">
        <Select className="w-full" value={designation} options={designations} onChange={setDesignation} />
      </Field>
      {designation === "other" && (
        <Field label="Designation (other)">
          <Input maxLength={100} value={designationOther} onChange={(event) => setDesignationOther(event.target.value)} />
        </Field>
      )}
      <Field label="Phone (optional)">
        <Input
          maxLength={20}
          value={phone}
          status={phoneInvalid ? "error" : undefined}
          onChange={(event) => setPhone(event.target.value)}
        />
      </Field>
      {phoneInvalid && <div className="text-xs text-red-600">6–19 digits, spaces, ( ) or -, optionally starting with +.</div>}
      {!recipient && canSetMailRole && (
        <Field label="Mail role (optional; empty = To for an APD, else CC)">
          <Select className="w-full" allowClear value={mailRole} options={mailRoles} onChange={setMailRole} />
        </Field>
      )}
    </ActionModal>
  );
};

export default RecipientFormModal;
