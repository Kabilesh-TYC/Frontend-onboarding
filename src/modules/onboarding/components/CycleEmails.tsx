import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Tag } from "antd";
import pyservices from "../../../pyservices/client";
import { emailBounceStatus } from "../bounce";
import { errorText, formatDateTime, statusColor } from "../format";
import EmailStatusTag from "./EmailStatusTag";
import { optionLabel } from "../meta";
import { CYCLE_COLUMN_WIDTHS } from "../surface";
import type { CycleDetail, EmailListItem, Option } from "../types";

interface CycleEmailsProps {
  cycleId: string;
  emailKinds?: Option[];
  emailStatuses?: Option[];
}

/**
 * The email rows' columns: the list's box starts 13px into the table (its 12px margin and 1px border), so the first
 * column, empty, fills the rest of the Cycle column; each cell has the table cells' 8px side padding.
 */
const EMAIL_COLUMNS = [
  `${CYCLE_COLUMN_WIDTHS.cycle - 13}px`,
  `${CYCLE_COLUMN_WIDTHS.purpose}px`,
  `${CYCLE_COLUMN_WIDTHS.status}px`,
  `${CYCLE_COLUMN_WIDTHS.started}px`,
  "minmax(0, 1fr)",
].join(" ");

/** When an email went out, or (not sent yet) when it was queued, in ms. */
const timeOf = (email: EmailListItem) => Date.parse(email.sentAt ?? email.createdAt);

/**
 * PRD API §9.5 GET /cycles/{id}: the cycle's emails as a light indented list, newest first (the API sends them oldest
 * first; one not sent yet counts from when it was queued), each linking to the email page. Loaded once when mounted
 * (the airport page remounts it after its own changes).
 */
const CycleEmails = ({ cycleId, emailKinds, emailStatuses }: CycleEmailsProps) => {
  const [emails, setEmails] = useState<EmailListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    pyservices
      .get<CycleDetail>(`/onboarding/cycles/${cycleId}`)
      // Reversed first, so emails with the same time keep the API's order, newest first.
      .then(({ data }) => live && setEmails([...data.emails].reverse().sort((a, b) => timeOf(b) - timeOf(a))))
      .catch((err) => live && setError(errorText(err)));
    return () => {
      live = false;
    };
  }, [cycleId]);

  if (error) return <Alert type="error" showIcon message={error} className="!mx-3 !mb-3" />;
  if (emails === null) return <div className="px-3 pb-3 text-sm text-slate-400">Loading emails…</div>;
  return (
    <ul className="mx-3 mb-3 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
      {emails.map((email) => (
        <li key={email.id} className="grid items-center py-2 pr-4 [&>*]:px-2" style={{ gridTemplateColumns: EMAIL_COLUMNS }}>
          <span aria-hidden="true" />
          <span className="truncate text-slate-700">
            {optionLabel(emailKinds, email.kind)}
            {email.sequenceInCycle !== null && <span className="ml-1 text-slate-400">{email.sequenceInCycle}</span>}
          </span>
          <span>
            {emailBounceStatus(email.status, email.recipients) ? (
              <EmailStatusTag status={email.status} recipients={email.recipients} />
            ) : (
              <Tag color={statusColor(email.status)}>{optionLabel(emailStatuses, email.status)}</Tag>
            )}
          </span>
          <span className="text-slate-500">{formatDateTime(email.sentAt)}</span>
          <Link to={`/onboarding/emails/${email.id}`} className="truncate">
            {email.subject || "(no subject)"}
          </Link>
        </li>
      ))}
    </ul>
  );
};

export default CycleEmails;
