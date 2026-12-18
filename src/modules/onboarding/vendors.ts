import type { VendorCategory } from "./types";

/** B107: the three lists of third-party vendors, in this order, with the names the card and its form show. */
export const VENDOR_LISTS: { category: VendorCategory; title: string }[] = [
  { category: "gha", title: "Approved GHA" },
  { category: "catering", title: "Approved Catering Providers" },
  { category: "mro", title: "Approved MRO" },
];

/** As PyServices (`MAX_PER_CATEGORY`, the form's organisation lists). */
export const VENDORS_PER_LIST = 10;
