import { createContext, useContext } from "react";

/**
 * What `login` answers, exactly as in SimplyFly (the copied pages/login/Login.tsx reads it): null once signed in,
 * `{ success: false, message }` on failure, or the first-login answer (customer accounts only, never for admins).
 */
export type LoginResult = {
  success: boolean;
  message: string;
  firstLogin?: boolean;
  userId?: string;
  role?: string;
  error?: string;
  accessToken?: string;
} | null;

/** Who is signed in, and the sign-in actions. Same field names as SimplyFly's AuthContext, without its extras. */
export interface AuthContextType {
  /** The signed-in account's role ("admin", "superadmin", ...), or null when nobody is signed in. */
  user: string | null;
  userId: string | null;
  isLoading: boolean;
  authError: string | null;
  login: (email: string, password: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
  initAuth: () => Promise<void>;
  clearAuthError: () => void;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
