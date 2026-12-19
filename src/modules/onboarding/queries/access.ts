import { queryOptions } from "@tanstack/react-query";
import type { AdminItem, AdminPermissions, CatalogItem, Me, MyPermissions, SuperadminItem } from "../types";
import { getData } from "./fetch";

/**
 * Who is signed in (GET /me) and what they may do (GET /onboarding/my-permissions, §26). Both are fetched again when
 * the tab comes back into view, so a permission a superadmin changes reaches the menu and buttons without a reload.
 * The Access page's admins, superadmins and permissions are under the same key, so a change there refreshes all of it.
 */
export const accessKeys = {
  all: ["access"] as const,
  me: () => [...accessKeys.all, "me"] as const,
  permissions: () => [...accessKeys.all, "permissions"] as const,
  admins: () => [...accessKeys.all, "admins"] as const,
  superadmins: () => [...accessKeys.all, "superadmins"] as const,
  catalog: () => [...accessKeys.all, "catalog"] as const,
  adminPermissions: (userId: string) => [...accessKeys.all, "admin-permissions", userId] as const,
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

/** The admins (with `canCreateAdmins`: true only with PyServices' own login, B105). */
export const adminsQuery = () =>
  queryOptions({
    queryKey: accessKeys.admins(),
    queryFn: () => getData<{ items: AdminItem[]; canCreateAdmins?: boolean }>("/onboarding/admins"),
  });

export const superadminsQuery = () =>
  queryOptions({
    queryKey: accessKeys.superadmins(),
    queryFn: () => getData<{ items: SuperadminItem[] }>("/onboarding/superadmins").then((data) => data.items),
  });

/** Every permission there is, with its group and default. */
export const permissionCatalogQuery = () =>
  queryOptions({
    queryKey: accessKeys.catalog(),
    queryFn: () => getData<{ items: CatalogItem[] }>("/onboarding/permissions/catalog").then((data) => data.items),
  });

/** One admin's permissions, each with whether it was set for them or is the default. */
export const adminPermissionsQuery = (userId: string) =>
  queryOptions({
    queryKey: accessKeys.adminPermissions(userId),
    queryFn: () => getData<AdminPermissions>(`/onboarding/admins/${encodeURIComponent(userId)}/permissions`),
  });
