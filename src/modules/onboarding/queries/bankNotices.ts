import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { BankNoticeItem, Page } from "../types";
import { getData, type ListParams } from "./fetch";

/** Bank notices (PRD API §12.7). */
export const bankNoticeKeys = {
  all: ["bank-notices"] as const,
  list: (params: ListParams) => [...bankNoticeKeys.all, "list", params] as const,
};

export const bankNoticeListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: bankNoticeKeys.list(params),
    placeholderData: keepPreviousData, // a list keeps the shown page while the next one loads
    queryFn: () => getData<Page<BankNoticeItem>>("/onboarding/bank-notices", params),
  });
