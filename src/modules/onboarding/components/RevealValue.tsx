import { useEffect, useState } from "react";
import { Tooltip } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { errorText } from "../format";

/** The fields POST /bank-accounts/{id}/reveal accepts (PRD API §12.2); a vendor's all but the billing email (B118). */
export type RevealField = "accountNumber" | "ifsc" | "accountHolder" | "billingEmail";

interface Revealed {
  field: string;
  value: string | null;
  hideAfterSeconds: number;
}

const EyeIcon = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {!open && <line x1="3" y1="3" x2="21" y2="21" />}
  </svg>
);

/** In the eye's place while the value is being fetched. */
const Spinner = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin" aria-hidden="true">
    <path d="M21 12a9 9 0 1 1-6.2-8.6" strokeLinecap="round" />
  </svg>
);

/**
 * A masked bank value with an eye button (B53, `bank.reveal`), as banking apps do it: a click calls §12.2 and shows
 * the full value, a second click hides it. No countdown is shown; the value is masked again silently after
 * `hideAfterSeconds` (30) and when the page is left. Each reveal is a `viewed` history entry on the server. The value
 * lives only in this component's state and is never logged. It takes the cell's width and is cut with "…" (full value
 * on hover), so revealing never resizes the table.
 */
const RevealValue = ({
  path,
  field,
  masked,
  canReveal,
}: {
  /** What the value belongs to: "/onboarding/bank-accounts/{id}" or "/onboarding/airports/{id}/vendors/{id}". */
  path: string;
  field: RevealField;
  masked: string | null;
  canReveal: boolean;
}) => {
  const [value, setValue] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [loading, setLoading] = useState(false);

  const [hideAfterMs, setHideAfterMs] = useState(0);

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => {
      setShown(false);
      setValue(null);
    }, hideAfterMs);
    return () => clearTimeout(timer);
  }, [shown, hideAfterMs]);

  if (masked === null) return <>—</>;
  if (!canReveal) return <>{masked}</>;

  const toggle = async () => {
    if (loading) return;
    if (shown) {
      setShown(false);
      setValue(null);
      return;
    }
    setLoading(true);
    try {
      const { data } = await pyservices.post<Revealed>(`${path}/reveal`, { field });
      setValue(data.value);
      setHideAfterMs(data.hideAfterSeconds * 1000);
      setShown(true);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <span className="flex w-full min-w-0 items-center gap-1.5">
      <span className={`truncate ${shown ? "text-brand-900" : ""}`} title={shown ? (value ?? undefined) : undefined}>
        {shown ? (value ?? "—") : masked}
      </span>
      {/* No `disabled` while loading (a disabled button drops the tooltip's pointer events); a spinner shows at once
          instead, and the tooltip waits a little so it does not jump under the pointer as its text changes. */}
      <Tooltip title={shown ? "Hide" : "Show (recorded in history)"} mouseEnterDelay={0.5}>
        <button
          type="button"
          onClick={toggle}
          aria-busy={loading}
          aria-label={shown ? "Hide value" : "Show value"}
          className={`inline-flex shrink-0 items-center rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-brand-700 ${loading ? "cursor-wait" : "cursor-pointer"}`}
        >
          {loading ? <Spinner /> : <EyeIcon open={!shown} />}
        </button>
      </Tooltip>
    </span>
  );
};

export default RevealValue;
