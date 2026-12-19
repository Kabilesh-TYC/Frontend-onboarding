import { queryOptions } from "@tanstack/react-query";
import type { Page, ReplyListItem } from "../types";
import { getData, type ListParams } from "./fetch";

/** Replies and Zoho form entries (PRD API §14). */
export const replyKeys = {
  all: ["replies"] as const,
  list: (params: ListParams) => [...replyKeys.all, "list", params] as const,
};

export const replyListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: replyKeys.list(params),
    queryFn: () => getData<Page<ReplyListItem>>("/onboarding/replies", params),
  });
