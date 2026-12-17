import type { ThemeConfig } from "antd";

/**
 * The app's one blue: "deep azure", the logo's azure (#3B8EFF) darkened so white text on it reads at 4.9:1. The same
 * stops are the Tailwind colours `brand-50` … `brand-950` (index.css @theme), so classes and antd stay in step.
 * `brand-700` is the main colour (buttons, switches, links, active text); 800 is its hover, 900 its pressed state.
 */
export const BRAND = {
  50: "#EBF3FC",
  100: "#D5E6F9",
  200: "#A9CBF1",
  300: "#7DB0E9",
  400: "#4F90DD",
  500: "#3482DA",
  600: "#2678D5",
  700: "#1F6FD1",
  800: "#1A5FB4",
  900: "#164F96",
  950: "#123F78",
} as const;

/** `BRAND[700]` as an rgb() with the given alpha, for shadows and glows. */
export const brandRgba = (alpha: number): string => `rgba(31, 111, 209, ${alpha})`;

/**
 * antd's colours for the whole app (App.tsx): every antd control (buttons, radios, checkboxes, switches, links, focus
 * rings, date pickers, tabs) takes the brand blue instead of antd's default #1677ff.
 */
export const APP_THEME: ThemeConfig = {
  token: {
    colorPrimary: BRAND[700],
    colorLink: BRAND[700],
    colorLinkHover: BRAND[800],
    colorLinkActive: BRAND[900],
    colorInfo: BRAND[700],
  },
};
