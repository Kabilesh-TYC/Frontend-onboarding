import type { ReactNode } from "react";
import { ConfigProvider, type ThemeConfig } from "antd";

/**
 * The look of the dashboard's Refresh button for antd buttons: rounded, medium weight, a light slate border with a
 * soft shadow, and a blue border and text on hover; primary buttons in the module's blue (Tailwind blue-700).
 */
const BUTTON_THEME: ThemeConfig = {
  components: {
    Button: {
      algorithm: true,
      colorPrimary: "#1d4ed8",
      colorPrimaryHover: "#1e40af",
      colorPrimaryActive: "#1e3a8a",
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
      defaultHoverColor: "#1d4ed8",
      defaultHoverBorderColor: "#60a5fa",
      defaultActiveBg: "#eff6ff",
      defaultActiveColor: "#1e40af",
      defaultActiveBorderColor: "#3b82f6",
      defaultShadow: "0 1px 2px 0 rgb(15 23 42 / 0.05)",
      primaryShadow: "0 1px 2px 0 rgb(29 78 216 / 0.25)",
      dangerShadow: "0 1px 2px 0 rgb(15 23 42 / 0.05)",
    },
  },
};

/** Gives the antd buttons inside it (and in the modals they open) the Refresh button's look; wraps the whole module. */
const ButtonStyle = ({ children }: { children: ReactNode }) => <ConfigProvider theme={BUTTON_THEME}>{children}</ConfigProvider>;

export default ButtonStyle;
