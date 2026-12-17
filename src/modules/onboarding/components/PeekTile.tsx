import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { brandRgba } from "../../../theme/brand";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Alert, Spin } from "antd";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { errorText } from "../format";

/** One item of a peek: a title, a line under it, when it happened, and the page it opens. */
export interface PeekRow {
  key: string;
  title: ReactNode;
  meta?: ReactNode;
  /** When it happened (ISO), shown as "3 days ago" with the exact time on hover. */
  at?: string | null;
  to: string;
}

/** What a tile's pop-up says: one line about the number, the button and the empty state. */
export interface PeekStory {
  /** The words after the number, e.g. "answers are waiting for your review". */
  headline: (count: number) => string;
  /** The words of the button to the list page, e.g. "Go to the review queue". */
  cta: string;
  /** Shown when there is nothing to list. */
  empty: string;
}

type Tone = "default" | "attention" | "danger";

const TONES: Record<Tone, { value: string; glow: string; strip: string }> = {
  default: { value: "text-slate-800", glow: brandRgba(0.22), strip: "from-brand-50" },
  attention: { value: "text-amber-600", glow: "rgba(217, 119, 6, 0.22)", strip: "from-amber-50" },
  danger: { value: "text-red-600", glow: "rgba(220, 38, 38, 0.2)", strip: "from-red-50" },
};

/** The card grows without a bounce; its contents fade in once it has room (text inside a scaling box would stretch). */
const GROW = { type: "spring", bounce: 0, duration: 0.42 } as const;

const exactTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

/** "just now", "5 hours ago", "yesterday", "12 days ago". */
const ago = (value: string): string => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 60) return minutes < 2 ? "just now" : `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
};

interface PeekTileProps {
  label: string;
  value: number;
  hint: ReactNode;
  tone?: Tone;
  /** The list page: the button at the bottom. */
  to: string;
  /** Reads the first items when the tile opens (each time). */
  load: () => Promise<PeekRow[]>;
  story: PeekStory;
}

/**
 * A dashboard number that grows into a pop-up (React Bits "Modal Cards", built on framer-motion's shared layout): only
 * the card itself is shared, and the pop-up's contents fade in after it has grown, so no text is stretched. The pop-up
 * shows the number with one line about it, then the first items behind it, each opening its page. Esc, the backdrop and × close
 * it; with reduced motion it fades instead of growing.
 */
const PeekTile = ({ label, value, hint, tone = "default", to, load, story }: PeekTileProps) => {
  const id = useId();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<PeekRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tileRef = useRef<HTMLButtonElement>(null);
  const colors = TONES[tone];
  const shared = (part: string) => (reduce ? undefined : `${id}-${part}`);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setRows(null);
    setError(null);
    load()
      .then((items) => live && setRows(items))
      .catch((err) => live && setError(errorText(err)));
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      live = false;
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
    // `load` is a new function on every render of the dashboard; reading again is wanted only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const close = () => {
    setOpen(false);
    tileRef.current?.focus({ preventScroll: true });
  };

  const reveal = (delay: number) => ({
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0, transition: { delay: reduce ? 0 : delay, duration: 0.24, ease: "easeOut" as const } },
    exit: { opacity: 0, transition: { duration: 0.1 } },
  });

  return (
    <>
      <motion.button
        ref={tileRef}
        type="button"
        layoutId={shared("card")}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        style={{ borderRadius: 12, visibility: open ? "hidden" : "visible" }}
        className="flex h-full w-full flex-col justify-between border border-slate-200 bg-white p-4 text-left shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-brand-400 hover:shadow-md"
      >
        <div className="text-sm text-slate-500">{label}</div>
        <div className={`mt-1 text-3xl font-semibold ${colors.value}`}>{value}</div>
        <div className="mt-2 flex w-full items-center justify-between gap-2 text-xs text-slate-500">
          <span>{hint}</span>
          <span className="shrink-0 font-medium text-brand-700">View</span>
        </div>
      </motion.button>

      {createPortal(
        <AnimatePresence>
          {open && (
            <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 md:p-8">
              <motion.div
                aria-hidden="true"
                className="absolute inset-0 bg-slate-900/30 backdrop-blur-[2px]"
                style={{ backgroundImage: `radial-gradient(ellipse at 50% 15%, ${colors.glow}, transparent 65%)` }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={close}
              />
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label={label}
                layoutId={shared("card")}
                initial={reduce ? { opacity: 0 } : undefined}
                animate={reduce ? { opacity: 1 } : undefined}
                exit={reduce ? { opacity: 0 } : undefined}
                transition={GROW}
                style={{ borderRadius: 20 }}
                className="relative flex max-h-[88vh] min-h-[min(26rem,88vh)] w-full max-w-2xl flex-col overflow-hidden border border-slate-200 bg-white shadow-2xl"
              >
                {/* The number */}
                <div className={`relative bg-gradient-to-b ${colors.strip} to-white px-6 pb-6 pt-6 md:px-8 md:pt-8`}>
                  <motion.button
                    {...reveal(0.16)}
                    type="button"
                    onClick={close}
                    aria-label="Close"
                    autoFocus
                    className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-full bg-white/80 text-slate-500 shadow-sm ring-1 ring-slate-200 transition hover:bg-white hover:text-slate-800"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </motion.button>
                  <motion.div {...reveal(0.16)}>
                    <div className="text-sm font-medium text-slate-500">{label}</div>
                    <div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-2 pr-12">
                      <div className={`text-6xl font-semibold leading-none tabular-nums ${colors.value}`}>{value}</div>
                      <div className="pb-1 text-xl font-medium text-slate-800">
                        {value > 0 ? story.headline(value) : "You're all caught up"}
                      </div>
                    </div>
                  </motion.div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 md:px-8">
                  {/* The items */}
                  <motion.section {...reveal(0.22)} aria-label="Waiting">
                    <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      {rows && rows.length > 0 ? (rows.length < value ? `The first ${rows.length}` : "Waiting now") : "Waiting now"}
                    </h3>
                    {error && <Alert type="error" showIcon message={error} />}
                    {!error && rows === null && (
                      <div className="flex justify-center py-10">
                        <Spin />
                      </div>
                    )}
                    {rows?.length === 0 && (
                      <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-200 px-6 py-10 text-center">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-green-50 text-green-600">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                            <path d="M5 12l5 5L20 7" />
                          </svg>
                        </span>
                        <p className="mt-3 text-sm text-slate-500">{story.empty}</p>
                      </div>
                    )}
                    {rows && rows.length > 0 && (
                      <ul className="space-y-3">
                        {rows.map((row) => (
                          <li key={row.key}>
                            <Link
                              to={row.to}
                              className="block rounded-2xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md motion-reduce:hover:translate-y-0"
                            >
                              <div className="flex items-start justify-between gap-4">
                                <div className="min-w-0">
                                  <div className="text-[15px] font-medium leading-snug text-slate-800">{row.title}</div>
                                  {row.meta && <div className="mt-1 text-sm text-slate-500">{row.meta}</div>}
                                </div>
                                {row.at && (
                                  <span
                                    title={exactTime.format(new Date(row.at))}
                                    className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600"
                                  >
                                    {ago(row.at)}
                                  </span>
                                )}
                              </div>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </motion.section>

                </div>

                <motion.div {...reveal(0.22)} className="flex items-center justify-between gap-3 border-t border-slate-100 px-6 py-4 md:px-8">
                  <span className="text-xs text-slate-400">{hint}</span>
                  <Link
                    to={to}
                    className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-medium !text-white shadow-sm transition hover:bg-brand-800"
                  >
                    {story.cta}
                  </Link>
                </motion.div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
};

export default PeekTile;
