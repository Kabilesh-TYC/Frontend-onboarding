import { createContext, useContext } from "react";

/** What OnboardingApp loaded: the keys of GET /onboarding/my-permissions (a confirmed superadmin gets every key). */
export interface OnboardingAccess {
  permissions: string[];
  isSuperadmin: boolean;
}

export const AccessContext = createContext<OnboardingAccess>({ permissions: [], isSuperadmin: false });

/** `can(key)`: whether to show a menu item or button. It only hides them; the API still decides (403 shown). */
export const useCan = (): ((key: string) => boolean) => {
  const { permissions } = useContext(AccessContext);
  return (key: string) => permissions.includes(key);
};
