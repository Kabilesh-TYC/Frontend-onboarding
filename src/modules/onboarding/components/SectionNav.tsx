import { Tooltip } from "antd";

/** A part of a page: its key, its label, an icon (an SVG path, 24 × 24, stroked) and an optional count. */
export interface SectionNavItem {
  value: string;
  label: string;
  icon: string;
  count?: number;
}

interface SectionNavProps {
  items: SectionNavItem[];
  active: string;
  onSelect: (value: string) => void;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  /** The small label beside the fold button ("Contents"); null shows the button alone. Also the menu's name. */
  title?: string | null;
}

const Icon = ({ path, className }: { path: string; className: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`h-4 w-4 shrink-0 ${className}`} aria-hidden="true">
    <path d={path} />
  </svg>
);

/**
 * The page's contents menu: a white card with one row per part (icon, label, count); the current row is tinted with a
 * bar on its left. The burger folds it to a strip of icons (labels on hover) and opens it again. Rows have a fixed
 * height, so folding changes only the width, never the height.
 */
const SectionNav = ({ items, active, onSelect, collapsed, onCollapsedChange, title = "Contents" }: SectionNavProps) => (
  <nav className="overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm" aria-label={title ?? "Contents"}>
    <div className={`flex items-center pb-1 ${collapsed ? "justify-center" : title ? "justify-between pl-2" : "justify-end"}`}>
      {!collapsed && title && <span className="truncate text-xs font-semibold text-slate-600">{title}</span>}
      <button
        type="button"
        onClick={() => onCollapsedChange(!collapsed)}
        aria-label={collapsed ? "Open the menu" : "Fold the menu"}
        aria-expanded={!collapsed}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
      >
        <Icon path="M4 6h16M4 12h16M4 18h16" className="" />
      </button>
    </div>
    {items.map((item) => {
      const current = item.value === active;
      const row = (
        <button
          key={item.value}
          type="button"
          aria-current={current || undefined}
          aria-label={collapsed ? item.label : undefined}
          onClick={() => onSelect(item.value)}
          className={`relative flex h-9 w-full items-center rounded-lg text-left text-sm transition-colors ${collapsed ? "justify-center px-0" : "gap-2.5 px-2"} ${current ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-800"}`}
        >
          <span
            aria-hidden="true"
            className={`absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-brand-600 transition-opacity duration-200 ${current ? "opacity-100" : "opacity-0"}`}
          />
          <span className="relative">
            <Icon path={item.icon} className={current ? "text-brand-600" : "text-slate-400"} />
            {collapsed && !!item.count && (
              <span className="absolute -right-1.5 -top-1.5 rounded-full bg-brand-600 px-1 text-[9px] font-semibold leading-[13px] text-white">
                {item.count}
              </span>
            )}
          </span>
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.count !== undefined && (
                <span
                  className={`rounded-full px-1.5 text-[11px] font-medium tabular-nums leading-[18px] ${current ? "bg-brand-100 text-brand-700" : "bg-slate-100 text-slate-500"}`}
                >
                  {item.count}
                </span>
              )}
            </>
          )}
        </button>
      );
      return collapsed ? (
        <Tooltip key={item.value} title={item.label} placement="right" mouseLeaveDelay={0}>
          {row}
        </Tooltip>
      ) : (
        row
      );
    })}
  </nav>
);

export default SectionNav;
