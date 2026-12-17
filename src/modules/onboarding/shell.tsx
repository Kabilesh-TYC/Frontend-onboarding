import { createContext, useContext, type ReactNode } from "react";

/**
 * What the app hosting this module puts in place of the "Back to SimplyFly" link (header and No access page).
 * Inside SimplyFly nothing is provided and the link shows as before; the standalone app provides a Log out button.
 */
export interface OnboardingShell {
  exitAction?: ReactNode;
}

export const OnboardingShellContext = createContext<OnboardingShell>({});

export const useOnboardingShell = (): OnboardingShell => useContext(OnboardingShellContext);
