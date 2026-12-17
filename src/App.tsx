import { useEffect, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import toast, { Toaster } from "react-hot-toast";
import { ConfigProvider } from "antd";
import { APP_THEME } from "./theme/brand";
import AuthRedirect from "./auth/AuthRedirect";
import { AuthProvider } from "./context/Auth/AuthProvider";
import { useAuth } from "./context/Auth/AuthContext";
import OnboardingApp from "./modules/onboarding/OnboardingApp";
import { OnboardingShellContext } from "./modules/onboarding/shell";
import PasswordRecovery from "./pages/forgotpasswordpage/ForgotPassword";
import LoginPage from "./pages/login/LoginForm";

/** The frame SimplyFly's Page.tsx puts around its signed-out pages (login, forgot password), without its footer. */
const PublicFrame = ({ children }: { children: ReactNode }) => (
  <div className="flex h-screen flex-col bg-gradient-to-br from-slate-900 via-brand-950 to-indigo-900">
    <main className="hide-scrollbar flex-1 overflow-y-auto">{children}</main>
  </div>
);

/** Sends anyone not signed in to /login. */
const RequireAuth = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
};

/** Shows the session check's errors (server unreachable, expired session, not an admin) as a toast. */
const AuthErrorToast = () => {
  const { authError, clearAuthError } = useAuth();
  useEffect(() => {
    if (authError) {
      toast.error(authError);
      clearAuthError();
    }
  }, [authError, clearAuthError]);
  return null;
};

/** The onboarding module with Log out where SimplyFly shows "Back to SimplyFly". */
const Onboarding = () => {
  const { logout } = useAuth();
  const logOutButton = (
    <button
      type="button"
      onClick={() => void logout()}
      className="cursor-pointer font-medium text-current underline-offset-2 hover:underline"
    >
      Log out
    </button>
  );
  return (
    <OnboardingShellContext.Provider value={{ exitAction: logOutButton }}>
      <OnboardingApp />
    </OnboardingShellContext.Provider>
  );
};

/**
 * Routes. The login, layout and forgot-password pages come from SimplyFly; /dashboard, where they land after signing
 * in, opens onboarding. There is no sign-up: accounts are created by an admin.
 */
const App = () => (
  <ConfigProvider theme={APP_THEME}>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicFrame>
                <LoginPage />
              </PublicFrame>
            }
          />
          <Route
            path="/forgot"
            element={
              <AuthRedirect>
                <PublicFrame>
                  <PasswordRecovery />
                </PublicFrame>
              </AuthRedirect>
            }
          />
          <Route path="/dashboard" element={<Navigate to="/onboarding" replace />} />
          <Route
            path="/onboarding/*"
            element={
              <RequireAuth>
                <Onboarding />
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/onboarding" replace />} />
        </Routes>
        <AuthErrorToast />
        <Toaster position="top-right" toastOptions={{ duration: 3000 }} />
      </BrowserRouter>
    </AuthProvider>
  </ConfigProvider>
);

export default App;
