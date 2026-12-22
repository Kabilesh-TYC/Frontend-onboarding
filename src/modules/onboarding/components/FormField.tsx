import type { ReactNode } from "react";
import { Tooltip } from "antd";
import { Info } from "lucide-react";

/** A form field's label: a red asterisk when the field is required, and an info icon with a tooltip for a hint. */
const FormField = ({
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

export default FormField;
