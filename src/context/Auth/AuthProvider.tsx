import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { isAxiosError } from "axios";
import { Spin } from "antd";
import { setAccessToken, setOnAuthFailure } from "../../service/axios";
import { decryptResponse } from "../../service/crypto";
import { fetchCurrentUser, UserLogin, UserLogOut } from "../AuthService";
import { AuthContext, type AuthContextType, type LoginResult } from "./AuthContext";

/** Roles that may use onboarding; the login backend also signs in customer accounts, which are turned away here. */
const ALLOWED_ROLES = ["admin", "superadmin"];
const NOT_ALLOWED = "This account can't use onboarding. Sign in with an admin account.";

interface Session {
  accessToken?: string;
  role?: string;
  id?: string | number | null;
}

/**
 * The SimplyFly sign-in flow without SimplyFly's extras (socket, alerts, countries, documents): the session comes from
 * GET /user/profile (refresh cookie), sign-in from POST /user/login, both answering an encrypted {accessToken, role, id}.
 * The access token lives in memory only (service/axios), as in SimplyFly.
 */
export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearLocalSession = useCallback(() => {
    setUser(null);
    setUserId(null);
    setAccessToken(null);
  }, []);

  /** Stores a decrypted session; false (and nothing stored) when it is incomplete or not an admin. */
  const applySession = useCallback((session: Session): boolean => {
    if (!session.accessToken || !session.role) {
      throw new Error("The server's answer was incomplete.");
    }
    if (!ALLOWED_ROLES.includes(session.role)) {
      return false;
    }
    setAccessToken(session.accessToken);
    setUser(session.role);
    setUserId(session.id !== undefined && session.id !== null ? String(session.id) : null);
    return true;
  }, []);

  const logout = useCallback(async () => {
    clearLocalSession();
    setAuthError(null);
    try {
      await UserLogOut();
    } catch (error) {
      console.error("Logout request failed:", error);
    }
  }, [clearLocalSession]);

  useEffect(() => {
    setOnAuthFailure(() => {
      clearLocalSession();
      setAuthError("Your session expired. Sign in again to continue.");
    });
    return () => setOnAuthFailure(null);
  }, [clearLocalSession]);

  const initAuth = useCallback(async () => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const res = await fetchCurrentUser();
      if (!res?.success || !res?.data) {
        throw new Error("The server did not return a valid session.");
      }
      if (!applySession(decryptResponse(res.data))) {
        clearLocalSession();
        setAuthError(NOT_ALLOWED);
        void UserLogOut().catch(() => undefined);
      }
    } catch (error) {
      // No refresh cookie (first visit, signed out, expired) answers 401/403: simply not signed in.
      const noSession = isAxiosError(error) && (error.response?.status === 401 || error.response?.status === 403);
      if (!noSession) {
        console.error("Auth initialization error:", error);
      }
      // No answer at all (server down, wrong VITE_API_URL): say so, rather than a vague session error.
      const unreachable = isAxiosError(error) && !error.response;
      clearLocalSession();
      setAuthError(
        noSession ? null : unreachable ? "Can't reach the sign-in server. Try again shortly." : "Could not verify your session.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [applySession, clearLocalSession]);

  useEffect(() => {
    void initAuth();
  }, [initAuth]);

  /**
   * SimplyFly's login contract (see LoginResult). The copied login page shows a failure's `message` as a toast, so it
   * is not put in authError too (which is for the session check and an expired session).
   */
  const login = useCallback(
    async (email: string, password: string): Promise<LoginResult> => {
      setAuthError(null);
      if (!email || !password) {
        return { success: false, message: "Enter both your email and password." };
      }
      try {
        const res = await UserLogin(email, password);
        if (!res?.data) {
          throw new Error("The server did not return a valid session.");
        }
        const session: Session = decryptResponse(res.data);
        if (!session.role || !ALLOWED_ROLES.includes(session.role)) {
          // Customer accounts (including their first-login password change) are not for onboarding.
          if (!res.firstLogin) {
            void UserLogOut().catch(() => undefined);
          }
          return { success: false, message: NOT_ALLOWED };
        }
        if (res.firstLogin) {
          const userId = session.id !== undefined && session.id !== null ? String(session.id) : undefined;
          return { ...res, accessToken: session.accessToken, role: session.role, userId };
        }
        applySession(session);
        return null;
      } catch (error) {
        // UserLogin rethrows with the server's message ("Invalid email or password", ...), or "Login failed. Please
        // try again." when the server does not answer (it keeps no other detail).
        const message = !navigator.onLine
          ? "No connection. Check your network and try again."
          : error instanceof Error && error.message
            ? error.message
            : "Sign-in failed. Try again.";
        return { success: false, message };
      }
    },
    [applySession],
  );

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo<AuthContextType>(
    () => ({ user, userId, isLoading, authError, login, logout, initAuth, clearAuthError }),
    [user, userId, isLoading, authError, login, logout, initAuth, clearAuthError],
  );

  return (
    <AuthContext.Provider value={value}>
      {isLoading ? (
        <div className="flex min-h-screen items-center justify-center bg-[#e9eff8]">
          <Spin size="large" />
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
};
