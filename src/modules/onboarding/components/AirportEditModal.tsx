import { useState, type ReactNode } from "react";
import { Input, Select, Tooltip } from "antd";
import { Info } from "lucide-react";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { isStale, STALE_FORM_MESSAGE, textOrNull } from "../format";
import type { Airport, AirportUpdateBody, Option } from "../types";
import ActionModal from "./ActionModal";
import ToggleSwitch from "./ToggleSwitch";

interface AirportEditModalProps {
  airport: Airport;
  operatorTypes: Option[];
  /** The 200 Airport of the PATCH. */
  onSaved: (airport: Airport) => void;
  /** Called after a 409 stale, so the page shows the current airport. */
  onStale: () => void;
  onClose: () => void;
}

const IATA = /^[A-Z]{3}$/;

/**
 * A labelled field: the label (a red asterisk when required, an info icon with `tip` as its tooltip), the control a
 * little below it, then an optional hint.
 */
const Field = ({
  label,
  required,
  tip,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  tip?: string;
  hint?: ReactNode;
  children: ReactNode;
}) => (
  <label className="block text-sm">
    <span className="mb-1 flex items-center gap-1 font-medium text-slate-700">
      {label}
      {required && <span className="text-red-500">*</span>}
      {tip && (
        <Tooltip title={tip}>
          <Info size={14} className="text-slate-400" />
        </Tooltip>
      )}
    </span>
    {children}
    {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
  </label>
);

/** A group of fields under a small heading. */
const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="space-y-3">
    <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</legend>
    {children}
  </fieldset>
);

/** An on/off setting: its name and what it means on the left, the switch on the right. */
const SwitchRow = ({
  label,
  description,
  checked,
  onChange,
  children,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
}) => (
  <div className="rounded-lg px-3 py-2.5 ring-1 ring-slate-200">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-sm font-medium text-slate-800">{label}</div>
        <div className="text-xs text-slate-500">{description}</div>
      </div>
      <ToggleSwitch checked={checked} onChange={onChange} ariaLabel={label} />
    </div>
    {children}
  </div>
);

/**
 * PRD API §7.5 PATCH /airports/{id} (`airports.edit`): only the changed fields, with `lockVersion` and an optional
 * reason. `icaoCode` is never sent; `iataCode` only while the stored value is null. Grouped as Airport, Operator and
 * Status; each on/off setting is a row that says what it means.
 */
const AirportEditModal = ({ airport: shown, operatorTypes, onSaved, onStale, onClose }: AirportEditModalProps) => {
  // The airport as it was when the form opened: the changes and the lockVersion are against it, so a newer version
  // loaded meanwhile (another admin's save) answers 409 instead of being overwritten.
  const [airport] = useState(shown);
  const [name, setName] = useState(airport.name);
  const [operatorName, setOperatorName] = useState(airport.operatorName);
  const [operatorType, setOperatorType] = useState(airport.operatorType);
  const [state, setState] = useState(airport.state);
  const [city, setCity] = useState(airport.city);
  const [iataCode, setIataCode] = useState(airport.iataCode ?? "");
  const [emailContactable, setEmailContactable] = useState(airport.emailContactable);
  const [notContactableReason, setNotContactableReason] = useState(airport.notContactableReason ?? "");
  const [isActive, setIsActive] = useState(airport.isActive);

  const iataEditable = airport.iataCode === null;
  const iata = iataCode.trim().toUpperCase();
  const reasonText = textOrNull(notContactableReason);

  // Only the changed fields (§7.5); a required string is never sent empty.
  const changes: Omit<AirportUpdateBody, "lockVersion" | "reason"> = {};
  const text = (key: "name" | "operatorName" | "state" | "city", value: string) => {
    const trimmed = value.trim();
    if (trimmed !== airport[key]) changes[key] = trimmed;
  };
  text("name", name);
  text("operatorName", operatorName);
  text("state", state);
  text("city", city);
  if (operatorType !== airport.operatorType) changes.operatorType = operatorType;
  if (iataEditable && iata) changes.iataCode = iata;
  if (emailContactable !== airport.emailContactable) changes.emailContactable = emailContactable;
  // With emailContactable true the API clears the reason itself (§7.5).
  if (!emailContactable && reasonText !== null && reasonText !== airport.notContactableReason) {
    changes.notContactableReason = reasonText;
  }
  if (isActive !== airport.isActive) changes.isActive = isActive;

  const invalid =
    !name.trim() ||
    !operatorName.trim() ||
    !state.trim() ||
    !city.trim() ||
    (iataEditable && iata !== "" && !IATA.test(iata)) ||
    (!emailContactable && reasonText === null);

  const submit = async (reason: string) => {
    const body: AirportUpdateBody = { lockVersion: airport.lockVersion, ...changes };
    if (reason) body.reason = reason;
    try {
      const { data } = await pyservices.patch<Airport>(`/onboarding/airports/${airport.id}`, body);
      onSaved(data);
    } catch (err) {
      if (!isStale(err)) throw err;
      // Returning closes the modal: re-submitting the old form against the reloaded airport would send its untouched
      // fields as changes and undo the other change.
      toast.error(STALE_FORM_MESSAGE);
      onStale();
    }
  };

  return (
    <ActionModal
      title={`Edit ${airport.name} · ${airport.icaoCode}`}
      width={880}
      reason="optional"
      okDisabled={invalid || Object.keys(changes).length === 0}
      onSubmit={submit}
      onClose={onClose}
    >
      {/* Two columns on wide windows (Airport on the left; Operator and Status on the right), one on narrow ones. */}
      <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        <Group title="Airport">
          <Field label="Name" required>
            <Input maxLength={200} value={name} status={name.trim() ? undefined : "error"} onChange={(event) => setName(event.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="ICAO code" hint="Can't be changed">
              <Input value={airport.icaoCode} disabled />
            </Field>
            <Field
              label="IATA code"
              tip={iataEditable ? "Optional. Once set, it cannot be changed." : undefined}
              hint={iataEditable ? (iata !== "" && !IATA.test(iata) ? "Three letters, e.g. MAA" : undefined) : "Can't be changed"}
            >
              <Input
                maxLength={3}
                value={iataCode}
                disabled={!iataEditable}
                placeholder={iataEditable ? "e.g. MAA" : undefined}
                status={iataEditable && iata !== "" && !IATA.test(iata) ? "error" : undefined}
                onChange={(event) => setIataCode(event.target.value.toUpperCase())}
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="City" required>
              <Input maxLength={150} value={city} status={city.trim() ? undefined : "error"} onChange={(event) => setCity(event.target.value)} />
            </Field>
            <Field label="State" required>
              <Input maxLength={100} value={state} status={state.trim() ? undefined : "error"} onChange={(event) => setState(event.target.value)} />
            </Field>
          </div>
        </Group>

        <div className="space-y-5">
          <Group title="Operator">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Operator name" required>
                <Input
                  maxLength={255}
                  value={operatorName}
                  status={operatorName.trim() ? undefined : "error"}
                  onChange={(event) => setOperatorName(event.target.value)}
                />
              </Field>
              <Field label="Operator type" required>
                <Select className="w-full" value={operatorType} options={operatorTypes} onChange={setOperatorType} />
              </Field>
            </div>
          </Group>

          <Group title="Status">
            <SwitchRow
              label="Active"
              description={isActive ? "Included in mailing." : "Left out of all mailing."}
              checked={isActive}
              onChange={setIsActive}
            />
            <SwitchRow
              label="Can be emailed"
              description={emailContactable ? "Requests and reminders can be sent." : "Nothing is sent until this is on."}
              checked={emailContactable}
              onChange={setEmailContactable}
            >
              {!emailContactable && (
                <div className="mt-2.5">
                  <Field label="Why it can't be emailed" required hint={reasonText === null ? "Needed while emailing is off" : undefined}>
                    <Input.TextArea
                      autoSize={{ minRows: 2, maxRows: 6 }}
                      style={{ resize: "none" }}
                      maxLength={255}
                      value={notContactableReason}
                      status={reasonText === null ? "error" : undefined}
                      onChange={(event) => setNotContactableReason(event.target.value)}
                    />
                  </Field>
                </div>
              )}
            </SwitchRow>
          </Group>
        </div>
      </div>
    </ActionModal>
  );
};

export default AirportEditModal;
