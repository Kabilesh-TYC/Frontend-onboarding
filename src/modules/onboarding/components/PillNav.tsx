import { useId } from "react";
import { motion, useReducedMotion } from "framer-motion";

interface PillNavProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  /** Fill the width it is given (set with `className`), each view an equal share; else as wide as its labels. */
  stretch?: boolean;
  className?: string;
}

const SLIDE = { type: "spring", stiffness: 420, damping: 36, mass: 0.7 } as const;

/**
 * A pill bar of views in the module's blue (after the Dribbble "Navbar Interaction"): the chosen view sits on a white
 * pill that slides to the next one; the others get a faint glow on hover. Without motion (prefers-reduced-motion) the
 * pill jumps. Where the views do not fit (a phone), the bar scrolls sideways.
 */
const PillNav = <T extends string>({ options, value, onChange, ariaLabel, stretch = false, className = "" }: PillNavProps<T>) => {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`${stretch ? "flex" : "inline-flex"} max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-gradient-to-r from-brand-600 to-brand-500 p-1 [scrollbar-width:none] shadow-[0_6px_16px_-6px_rgb(59_130_246/0.5)] ${className}`}
    >
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={chosen}
            onClick={() => onChange(option.value)}
            className={`relative rounded-full px-3.5 py-1.5 text-sm ${stretch ? "flex-1 text-center" : ""} font-medium outline-none transition-colors duration-200 ease-out focus-visible:ring-2 focus-visible:ring-white/70 ${chosen ? "text-brand-700" : "text-brand-50 hover:bg-white/15 hover:text-white"}`}
          >
            {chosen && (
              <motion.span
                layoutId={`${id}-pill`}
                transition={reduce ? { duration: 0 } : SLIDE}
                className="absolute inset-0 rounded-full bg-white shadow-sm"
                aria-hidden="true"
              />
            )}
            <span className="relative block whitespace-nowrap leading-5">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
};

export default PillNav;
