/** Tints for the airport page's overview cards (components/CardBits.tsx). */

export type Tone = "blue" | "green" | "amber" | "orange" | "red" | "purple" | "slate";

/** Tailwind classes per tone (whole strings, so Tailwind keeps them). */
export const TONES: Record<Tone, string> = {
  blue: "bg-brand-50 text-brand-700 ring-brand-100",
  green: "bg-green-50 text-green-700 ring-green-100",
  amber: "bg-amber-50 text-amber-700 ring-amber-100",
  orange: "bg-orange-50 text-orange-700 ring-orange-100",
  red: "bg-red-50 text-red-700 ring-red-100",
  purple: "bg-purple-50 text-purple-700 ring-purple-100",
  slate: "bg-slate-50 text-slate-600 ring-slate-200",
};

/** The antd Tag colours of labels.ts, as tones. */
const TAG_TONES: Record<string, Tone> = { blue: "blue", green: "green", gold: "amber", orange: "orange", red: "red", purple: "purple" };

export const tagTone = (color: string): Tone => TAG_TONES[color] ?? "slate";

/** For an overview card's body (antd `styles.body`): fills the card, so a footer with `mt-auto` sits at its foot. */
export const CARD_BODY = { flex: 1, display: "flex", flexDirection: "column" } as const;
