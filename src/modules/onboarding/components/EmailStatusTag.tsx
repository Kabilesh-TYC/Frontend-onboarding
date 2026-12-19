import { Tag } from "antd";
import { emailBounceStatus } from "../bounce";
import { EMAIL_STATUSES } from "../labels";
import type { RecipientCounts } from "../types";
import StatusTag from "./StatusTag";

/** An email's status Tag; "Bounced" or "Partly bounced" (red / orange) instead of "Sent" when its addresses bounced. */
const EmailStatusTag = ({ status, recipients }: { status: string; recipients: RecipientCounts }) => {
  const bounced = emailBounceStatus(status, recipients);
  return bounced ? <Tag color={bounced.color}>{bounced.label}</Tag> : <StatusTag list={EMAIL_STATUSES} value={status} />;
};

export default EmailStatusTag;
