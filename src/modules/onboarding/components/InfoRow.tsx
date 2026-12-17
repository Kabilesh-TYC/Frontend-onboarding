import type { ReactNode } from "react";

/** A label on the left and its value on the right, one per line in a card. */
const InfoRow = ({ label, children }: { label: ReactNode; children: ReactNode }) => (
  <div className="flex items-start justify-between gap-4 border-b border-slate-100 py-2 text-sm last:border-b-0">
    <span className="shrink-0 text-slate-500">{label}</span>
    <span className="text-right font-medium text-slate-800">{children}</span>
  </div>
);

export default InfoRow;
