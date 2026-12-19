import { bounceWords } from "../bounce";

/** Why an address bounced, in plain words (the mail server's own text stays in the database only). */
const BounceReason = ({ reason, address }: { reason: string | null; address: string }) => (
  <span className="mt-1 block text-xs text-slate-700">{bounceWords(reason, address)}</span>
);

export default BounceReason;
