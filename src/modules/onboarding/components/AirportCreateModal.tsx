import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Input, Modal, Select, Space, Tooltip } from "antd";
import { Info } from "lucide-react";
import pyservices from "../../../pyservices/client";
import { errorBody, errorText, textOrNull } from "../format";
import type { Airport, AirportCreateBody, Option } from "../types";
import ToggleSwitch from "./ToggleSwitch";

interface AirportCreateModalProps {
  operatorTypes: Option[];
  onClose: () => void;
}

/** The note the airport page shows after a 201 (it reads `state.created`). */
export interface AirportCreatedState {
  created: true;
}

const ICAO = /^[A-Z]{4}$/;
const IATA = /^[A-Z]{3}$/;

const CONFLICT_MESSAGES: Record<string, string> = {
  icao_exists: "An airport with this ICAO code already exists.",
  iata_exists: "Another airport (possibly a deleted one) already has this IATA code.",
};

/** A form field's label: a red asterisk when the field is required, and an info icon with a tooltip for a hint. */
const Field = ({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
}) => (
  <label className="block text-sm">
    <span className="inline-flex items-center gap-1">
      {label}
      {required && <span className="text-red-500">*</span>}
      {hint && (
        <Tooltip title={hint}>
          <Info size={14} className="text-slate-400" />
        </Tooltip>
      )}
    </span>
    {children}
  </label>
);

/**
 * PRD API §7.4 POST /airports (`airports.edit`, B50): the airport fields only — no `recipients`, no `mailing`, so
 * automatic mailing starts off; recipients and mailing are set on the new airport's page, which opens after the 201.
 * `atcSatcoApplicable` is never sent, so the operator type's default applies (it can be changed on the airport's page).
 */
const AirportCreateModal = ({ operatorTypes, onClose }: AirportCreateModalProps) => {
  const navigate = useNavigate();
  const [icaoCode, setIcaoCode] = useState("");
  const [iataCode, setIataCode] = useState("");
  const [name, setName] = useState("");
  const [operatorName, setOperatorName] = useState("");
  const [operatorType, setOperatorType] = useState<string | undefined>(undefined);
  const [state, setState] = useState("");
  const [city, setCity] = useState("");
  const [emailContactable, setEmailContactable] = useState(true);
  const [notContactableReason, setNotContactableReason] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletedAirportId, setDeletedAirportId] = useState<string | null>(null);

  const icao = icaoCode.trim().toUpperCase();
  const iata = iataCode.trim().toUpperCase();
  const reasonText = textOrNull(notContactableReason);

  const invalid =
    !ICAO.test(icao) ||
    (iata !== "" && !IATA.test(iata)) ||
    !name.trim() ||
    !operatorName.trim() ||
    !operatorType ||
    !state.trim() ||
    !city.trim() ||
    (!emailContactable && reasonText === null);

  const submit = async () => {
    if (invalid || !operatorType) return;
    const body: AirportCreateBody = {
      icaoCode: icao,
      name: name.trim(),
      operatorName: operatorName.trim(),
      operatorType,
      state: state.trim(),
      city: city.trim(),
      emailContactable,
      isActive,
    };
    if (iata) body.iataCode = iata;
    if (!emailContactable && reasonText) body.notContactableReason = reasonText;
    setSaving(true);
    setError(null);
    setDeletedAirportId(null);
    try {
      const { data } = await pyservices.post<Airport>("/onboarding/airports", body);
      const created: AirportCreatedState = { created: true };
      navigate(`/onboarding/airports/${data.id}`, { state: created });
    } catch (err) {
      const errBody = errorBody(err);
      const airportId = errBody?.details?.[0]?.airportId;
      if (errBody?.code === "airport_deleted" && typeof airportId === "string") {
        setDeletedAirportId(airportId);
      } else {
        setError((errBody?.code && CONFLICT_MESSAGES[errBody.code]) || errorText(err));
      }
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title="Add airport"
      okText="Add airport"
      okButtonProps={{ disabled: invalid }}
      confirmLoading={saving}
      onOk={submit}
      onCancel={onClose}
      destroyOnHidden
    >
      <Space direction="vertical" className="w-full">
        <div className="grid gap-2 md:grid-cols-2">
          <Field label="ICAO code" required>
            <Input
              maxLength={4}
              value={icaoCode}
              status={icao !== "" && !ICAO.test(icao) ? "error" : undefined}
              onChange={(event) => setIcaoCode(event.target.value.toUpperCase())}
            />
          </Field>
          <Field label="IATA code" hint="Optional. Once set, it cannot be changed.">
            <Input
              maxLength={3}
              value={iataCode}
              status={iata !== "" && !IATA.test(iata) ? "error" : undefined}
              onChange={(event) => setIataCode(event.target.value.toUpperCase())}
            />
          </Field>
        </div>
        <Field label="Name" required>
          <Input maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Operator name" required>
          <Input maxLength={255} value={operatorName} onChange={(event) => setOperatorName(event.target.value)} />
        </Field>
        <Field label="Operator type" required>
          <Select className="w-full" value={operatorType} options={operatorTypes} onChange={setOperatorType} />
        </Field>
        <div className="grid gap-2 md:grid-cols-2">
          <Field label="State" required>
            <Input maxLength={100} value={state} onChange={(event) => setState(event.target.value)} />
          </Field>
          <Field label="City" required>
            <Input maxLength={150} value={city} onChange={(event) => setCity(event.target.value)} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-6 text-sm">
          <span className="flex items-center gap-2">
            <ToggleSwitch checked={emailContactable} onChange={setEmailContactable} /> Email contactable
          </span>
          <span className="flex items-center gap-2">
            <ToggleSwitch checked={isActive} onChange={setIsActive} /> Active
          </span>
        </div>
        {!emailContactable && (
          <Field label="Why it is not contactable" required>
            <Input.TextArea
              rows={2}
              maxLength={255}
              value={notContactableReason}
              onChange={(event) => setNotContactableReason(event.target.value)}
            />
          </Field>
        )}
        {error && <Alert type="error" showIcon message={error} />}
        {deletedAirportId && (
          <Alert
            type="error"
            showIcon
            message={
              <span>
                A deleted airport has this ICAO code;{" "}
                <Link to={`/onboarding/airports/${deletedAirportId}`}>restore it there</Link>.
              </span>
            }
          />
        )}
      </Space>
    </Modal>
  );
};

export default AirportCreateModal;
