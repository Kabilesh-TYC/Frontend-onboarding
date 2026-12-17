import type { ReactNode } from "react";
import { ConfigProvider, type ThemeConfig } from "antd";
import { BRAND, brandRgba } from "../../../theme/brand";

/**
 * The look of the dashboard's Refresh button for antd buttons: rounded, medium weight, a light slate border with a
 * soft shadow, and a brand border and text on hover; primary buttons in the app's one blue (src/theme/brand.ts).
 */
const BUTTON_THEME: ThemeConfig = {
  components: {
    Button: {
      algorithm: true,
      colorPrimary: BRAND[700],
      colorPrimaryHover: BRAND[800],
      colorPrimaryActive: BRAND[900],
      borderRadius: 8,
      borderRadiusSM: 7,
      fontWeight: 500,
      controlHeight: 34,
      controlHeightSM: 28,
      paddingInline: 12,
      paddingInlineSM: 10,
      defaultBg: "#ffffff",
      defaultColor: "#334155",
      defaultBorderColor: "#e2e8f0",
      defaultHoverBg: "#ffffff",
      defaultHoverColor: BRAND[700],
      defaultHoverBorderColor: BRAND[300],
      defaultActiveBg: BRAND[50],
      defaultActiveColor: BRAND[800],
      defaultActiveBorderColor: BRAND[400],
      defaultShadow: "0 1px 2px 0 rgb(15 23 42 / 0.05)",
      primaryShadow: `0 1px 2px 0 ${brandRgba(0.25)}`,
      dangerShadow: "0 1px 2px 0 rgb(15 23 42 / 0.05)",
    },
  },
};

/** Gives the antd buttons inside it (and in the modals they open) the Refresh button's look; wraps the whole module. */
const ButtonStyle = ({ children }: { children: ReactNode }) => <ConfigProvider theme={BUTTON_THEME}>{children}</ConfigProvider>;

export default ButtonStyle;
