import { queryOptions } from "@tanstack/react-query";
import type { Me, MyPermissions } from "../types";
import { getData } from "./fetch";

/**
 * Who is signed in (GET /me) and what they may do (GET /onboarding/my-permissions, §26). Both are fetched again when
 * the tab comes back into view, so a permission a superadmin changes reaches the menu and buttons without a reload.
 */
export const accessKeys = {
  all: ["access"] as const,
  me: () => [...accessKeys.all, "me"] as const,
  permissions: () => [...accessKeys.all, "permissions"] as const,
};

export const meQuery = () =>
  queryOptions({
    queryKey: accessKeys.me(),
    queryFn: () => getData<Me>("/me"),
  });

export const myPermissionsQuery = () =>
  queryOptions({
    queryKey: accessKeys.permissions(),
    queryFn: () => getData<MyPermissions>("/onboarding/my-permissions").then((data) => data.permissions),
  });
