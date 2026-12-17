import type { ReactNode } from "react";
import { ConfigProvider } from "antd";
import { CARD_LIFT, SURFACE_THEME, TABLE_HEAD } from "../surface";

/** Gives the antd cards and tables inside it the look of the airports list: lifted cards, tinted headers. */
const Surface = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <ConfigProvider theme={SURFACE_THEME}>
    <div className={`${TABLE_HEAD} ${CARD_LIFT} ${className}`}>{children}</div>
  </ConfigProvider>
);

export default Surface;
