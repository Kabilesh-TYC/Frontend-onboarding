import type { ThemeConfig } from "antd";
import { BRAND } from "../../theme/brand";

/** Tables apart from the page: a tinted header strip without column dividers, and a blue row hover. */
export const TABLE_THEME: ThemeConfig = {
  components: {
    Table: {
      headerBg: "#f1f5f9",
      headerColor: "#64748b",
      headerSplitColor: "transparent",
      headerBorderRadius: 0,
      borderColor: "#e2e8f0",
      rowHoverBg: BRAND[50],
      cellPaddingBlock: 14,
    },
  },
};

/** Cards with a light header strip, and the tables above. */
export const SURFACE_THEME: ThemeConfig = {
  components: {
    ...TABLE_THEME.components,
    Card: {
      headerBg: "#f8fafc",
      colorBorderSecondary: "#e2e8f0",
      headerFontSize: 15,
    },
  },
};

/** For a wrapper around antd tables: their column names in small capitals. */
export const TABLE_HEAD =
  "[&_.ant-table-thead>tr>th]:!py-2.5 [&_.ant-table-thead>tr>th]:!text-xs [&_.ant-table-thead>tr>th]:!font-semibold [&_.ant-table-thead>tr>th]:!uppercase [&_.ant-table-thead>tr>th]:!tracking-wide";

/** The soft shadow that lifts a card off the page. */
export const LIFT = "shadow-[0_1px_2px_rgb(15_23_42/0.08),0_12px_28px_-10px_rgb(26_95_180/0.22)]"; // the glow in brand-800

export const CARD_LIFT =
  "[&_.ant-card]:!shadow-[0_1px_2px_rgb(15_23_42/0.06),0_6px_16px_-4px_rgb(15_23_42/0.08)] [&_.ant-card-head]:!border-slate-200";

/**
 * For a wrapper around a page's cards: each card gets a blue top edge and a white header over a firmer line, and the
 * column-name rows of the tables inside them the same (white, firmer line), so headers stand apart from content.
 */
export const CARD_TOP_EDGE = [
  "[&_.ant-card]:!border-t-[3px] [&_.ant-card]:!border-t-brand-600",
  "[&_.ant-card-head]:!bg-white [&_.ant-card-head]:!border-b-slate-200",
  "[&_.ant-table-thead>tr>th]:!bg-white [&_.ant-table-thead>tr>th]:!border-b-slate-300",
].join(" ");

/**
 * The widths (px) of the cycles table's first columns on the airport page; the emails below a cycle (CycleEmails) use
 * the same, so each email's kind sits under Purpose, its status under Status and its time under Started (the subject
 * runs on from Closed).
 */
export const CYCLE_COLUMN_WIDTHS = { cycle: 72, purpose: 180, status: 150, started: 190 };
