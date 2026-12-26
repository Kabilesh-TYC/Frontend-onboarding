import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Alert, Button, Spin } from "antd";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { AccessContext, type OnboardingAccess } from "./access";
import { errorText } from "./format";
import { meQuery, myPermissionsQuery } from "./queries/access";
import { makeQueryClient } from "./queryClient";
import { useOnboardingShell } from "./shell";
import ButtonStyle from "./components/ButtonStyle";
import "./scrollbars.css";
import Access from "./pages/Access";
import AiUsage from "./pages/AiUsage";
import AirportDetail from "./pages/AirportDetail";
import AirportsList from "./pages/AirportsList";
import AnswerSetDetail from "./pages/AnswerSetDetail";
import BankNotices from "./pages/BankNotices";
import EmailDetail from "./pages/EmailDetail";
import Dashboard from "./pages/Dashboard";
import Emails from "./pages/Emails";
import Exports from "./pages/Exports";
import History from "./pages/History";
import ImportPage from "./pages/Import";
import ImportDetail from "./pages/ImportDetail";
import NoAccess from "./pages/NoAccess";
import Replies from "./pages/Replies";
import ReplyDetail from "./pages/ReplyDetail";
import ReviewQueue from "./pages/ReviewQueue";
import Settings from "./pages/Settings";
import Todo from "./pages/Todo";
import { useTodo } from "./todo";

/** One entry of the menu: `paths` are the pages it stays lit on, `count` the number beside it. */
interface MenuEntry {
  to: string;
  label: string;
  paths: string[];
  count?: number;
  tabs?: { to: string; label: string }[];
}

/** The setting groups an admin may see (§17); a confirmed superadmin sees every key. */
const SETTINGS_PERMISSIONS = ["mailing.toggle", "mailing_settings.edit", "ai_settings.edit"];

/**
 * What the module shows. Data already loaded wins over a failed refetch in the background, so the screen keeps
 * working; a 403, or no `view` permission, shows the "no access" page.
 */
const accessStatus = (
  meLoaded: boolean,
  permissions: string[] | undefined,
  failure: Error | null
): "loading" | "denied" | "error" | "ready" => {
  if (meLoaded && permissions) return permissions.includes("view") ? "ready" : "denied";
  if (!failure) return "loading";
  return isAxiosError(failure) && failure.response?.status === 403 ? "denied" : "error";
};

/**
 * The onboarding module (PRD API §26, B43): its own header and menu, nested routes under /onboarding/*. Loads
 * GET /me and GET /onboarding/my-permissions first; without `view` (or on 403) only the "no access" page is shown.
 * Both are queries (queries/access.ts), fetched again when the tab comes back into view. The Access page is for
 * confirmed superadmins (/me role "superadmin") only. The permission keys are passed to the
 * pages through AccessContext; menu items, routes and buttons follow them (B45), the API still decides.
 */
const OnboardingLayout = () => {
  const { exitAction } = useOnboardingShell();
  const meResult = useQuery(meQuery());
  const permissionsResult = useQuery(myPermissionsQuery());

  const failure = meResult.error ?? permissionsResult.error;
  const status = accessStatus(meResult.data !== undefined, permissionsResult.data, failure);
  const retry = () => {
    meResult.refetch();
    permissionsResult.refetch();
  };

  // Slim scrollbars that show only while scrolling or on hover, their space kept (scrollbars.css), only while the
  // module is open. Any scroll (the page or an inner area) marks the page as scrolling for 0.9 s.
  useEffect(() => {
    const root = document.documentElement;
    let idle: number | undefined;
    const scrolled = () => {
      root.setAttribute("data-onb-scrolling", "");
      window.clearTimeout(idle);
      idle = window.setTimeout(() => root.removeAttribute("data-onb-scrolling"), 900);
    };
    root.classList.add("onb-scrollbars");
    window.addEventListener("scroll", scrolled, { capture: true, passive: true });
    return () => {
      window.removeEventListener("scroll", scrolled, { capture: true });
      window.clearTimeout(idle);
      root.classList.remove("onb-scrollbars");
      root.removeAttribute("data-onb-scrolling");
    };
  }, []);

  const me = status === "ready" ? meResult.data ?? null : null;
  const name = me ? [me.firstName, me.lastName].filter(Boolean).join(" ") || me.email || me.userId : null;
  const isSuperadmin = me?.role === "superadmin";
  const permissions = status === "ready" ? permissionsResult.data ?? [] : [];
  const access: OnboardingAccess = { permissions, isSuperadmin };
  const canImport = permissions.includes("import.upload");
  const { pathname } = useLocation();
  const canSettings = isSuperadmin || SETTINGS_PERMISSIONS.some((key) => permissions.includes(key));
  const canHistory = permissions.includes("history.view");
  const canExports = isSuperadmin || permissions.includes("data.export"); // B49: data.export, or the bank export
  const canAiUsage = permissions.includes("ai_spend.view"); // B52

  const { count: todoCount } = useTodo(status === "ready");

  // B123: six entries. An entry's `tabs` are its pages, shown as tabs under the header while one of them is open.
  const settingsTabs = [
    ...(canSettings ? [{ to: "/onboarding/settings", label: "Settings" }] : []),
    ...(isSuperadmin ? [{ to: "/onboarding/access", label: "Access" }] : []),
    ...(canAiUsage ? [{ to: "/onboarding/ai-usage", label: "AI usage" }] : []),
  ];
  const emailTabs = [
    { to: "/onboarding/emails", label: "Sent by us" },
    { to: "/onboarding/replies", label: "Received" },
  ];
  const menu: MenuEntry[] = [
    { to: "/onboarding", label: "Dashboard", paths: [] },
    // The lists and pages where the work is done are opened from To do, so that entry stays lit on them.
    { to: "/onboarding/todo", label: "To do", count: todoCount, paths: ["/onboarding/todo", "/onboarding/review", "/onboarding/answer-sets", "/onboarding/bank-notices"] },
    // B85, B86: the imports and the Exports page are reached from the Airports page.
    { to: "/onboarding/airports", label: "Airports", paths: ["/onboarding/airports", "/onboarding/import", "/onboarding/exports"] },
    { to: "/onboarding/emails", label: "Emails", paths: emailTabs.map((tab) => tab.to), tabs: emailTabs },
    ...(canHistory ? [{ to: "/onboarding/history", label: "History", paths: ["/onboarding/history"] }] : []),
    ...(settingsTabs.length > 0
      ? [{ to: settingsTabs[0].to, label: canSettings ? "Settings" : settingsTabs[0].label, paths: settingsTabs.map((tab) => tab.to), tabs: settingsTabs }]
      : []),
  ];
  const current = menu.find((entry) => pathname.replace(/\/$/, "") === entry.to || entry.paths.some((path) => pathname.startsWith(path)));
  const tabs = current?.tabs?.some((tab) => tab.to === pathname) && current.tabs.length > 1 ? current.tabs : null;

  return (
    <ButtonStyle>
      <div className="min-h-screen bg-[#e9eff8]">
        <header className="bg-gradient-to-r from-brand-900 to-brand-700 text-white shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
            <div className="flex items-center gap-2">
              {/* The app's logo, the same file as the browser tab's icon (public/favicon.png). */}
              <img src="/favicon.png" alt="SimplyFly Logo" className="h-8 w-8" />
              <span className="text-lg font-bold tracking-tight">SIMPLYFLY</span>
              <span className="ml-2 rounded-full bg-white/15 px-3 py-0.5 text-sm font-medium">Onboarding</span>
            </div>
            <div className="flex items-center gap-4 text-sm">
              {name && <span className="text-brand-100">{name}</span>}
              {exitAction ?? (
                <Link to="/dashboard" className="font-medium text-white underline-offset-2 hover:underline">
                  Back to SimplyFly
                </Link>
              )}
            </div>
          </div>
          {me && (
            <nav className="flex flex-wrap gap-1 px-4 md:px-6">
              {menu.map((entry) => (
                <Link
                  key={entry.label}
                  to={entry.to}
                  aria-current={entry === current ? "page" : undefined}
                  className={`flex items-center gap-2 rounded-t-lg px-4 py-2 text-sm font-medium ${
                    entry === current ? "bg-[#e9eff8] text-brand-900" : "text-brand-50 hover:bg-white/10"
                  }`}
                >
                  {entry.label}
                  {!!entry.count && (
                    <span className="rounded-full bg-amber-400 px-1.5 text-xs font-semibold leading-5 text-slate-900">{entry.count}</span>
                  )}
                </Link>
              ))}
            </nav>
          )}
        </header>

        {me && tabs && (
          <nav aria-label={current?.label} className="flex flex-wrap gap-x-6 border-b border-slate-300 px-4 pt-3 md:px-6">
            {tabs.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `-mb-px border-b-2 pb-2 text-sm font-medium ${
                    isActive ? "border-brand-600 !text-brand-700" : "border-transparent !text-slate-600 hover:!text-slate-900"
                  }`
                }
              >
                {tab.label}
              </NavLink>
            ))}
          </nav>
        )}

        <main>
          {status === "loading" && (
            <div className="flex justify-center p-12">
              <Spin size="large" />
            </div>
          )}
          {status === "denied" && <NoAccess />}
          {status === "error" && (
            <div className="p-4 md:p-6">
              <Alert
                type="error"
                showIcon
                message={errorText(failure)}
                action={
                  <Button onClick={retry} loading={meResult.isFetching || permissionsResult.isFetching}>
                    Retry
                  </Button>
                }
              />
            </div>
          )}
          {me && (
            <AccessContext.Provider value={access}>
              <Routes>
                <Route index element={<Dashboard />} />
                <Route path="todo" element={<Todo />} />
                <Route path="airports" element={<AirportsList />} />
                <Route path="airports/:id" element={<AirportDetail />} />
                <Route path="emails" element={<Emails />} />
                <Route path="emails/:id" element={<EmailDetail />} />
                <Route path="review" element={<ReviewQueue />} />
                <Route path="answer-sets/:id" element={<AnswerSetDetail />} />
                {canImport && <Route path="import" element={<ImportPage />} />}
                {canImport && <Route path="import/:id" element={<ImportDetail />} />}
                <Route path="replies" element={<Replies />} />
                <Route path="replies/:id" element={<ReplyDetail />} />
                <Route path="bank-notices" element={<BankNotices />} />
                {canHistory && <Route path="history" element={<History />} />}
                {canExports && <Route path="exports" element={<Exports />} />}
                {canAiUsage && <Route path="ai-usage" element={<AiUsage />} />}
                {canSettings && <Route path="settings" element={<Settings />} />}
                {isSuperadmin && <Route path="access" element={<Access />} />}
                <Route path="*" element={<Navigate to="/onboarding" replace />} />
              </Routes>
            </AccessContext.Provider>
          )}
        </main>
      </div>
    </ButtonStyle>
  );
};

/**
 * The module with its data cache (queryClient.ts) around it. The cache is made when the module opens and dropped when
 * it closes (logging out leaves it), so the next person to sign in on this browser starts with an empty one.
 */
const OnboardingApp = () => {
  const [queryClient] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <OnboardingLayout />
    </QueryClientProvider>
  );
};

export default OnboardingApp;
