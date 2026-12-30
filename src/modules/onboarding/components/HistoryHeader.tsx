import { useContext, type ReactNode } from "react";
import { AccessContext } from "../access";
import PillNav from "./PillNav";

export type HistorySection = "mine" | "onboarding" | "core";

interface HistoryHeaderProps {
  section: HistorySection;
  onSectionChange: (section: HistorySection) => void;
  total?: number;
  /** The section's own control, on the right. */
  children?: ReactNode;
}

/** History's title, its sections in the middle and the section's own control on the right (as Emails). */
const HistoryHeader = ({ section, onSectionChange, total, children }: HistoryHeaderProps) => {
  const { isSuperadmin } = useContext(AccessContext);
  const sections: { value: HistorySection; label: string }[] = [
    { value: "mine", label: "What you did" },
    { value: "onboarding", label: "Onboarding data" },
    ...(isSuperadmin ? [{ value: "core" as const, label: "Settings and access" }] : []),
  ];
  return (
    <div className="mb-5 mt-3 grid grid-cols-1 items-center gap-3 lg:grid-cols-[1fr_auto_1fr]">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-800">History</h1>
        {total !== undefined && (
          <div className="text-xs text-slate-500">
            {total} change{total === 1 ? "" : "s"}
          </div>
        )}
      </div>
      <div className="min-w-0 lg:justify-self-center">
        <PillNav<HistorySection> ariaLabel="History to show" value={section} options={sections} onChange={onSectionChange} />
      </div>
      <div className="lg:justify-self-end">{children}</div>
    </div>
  );
};

export default HistoryHeader;
