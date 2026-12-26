import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Inbox, Send } from "lucide-react";

const PAGES = [
  { key: "sent", to: "/onboarding/emails", label: "Sent", icon: Send },
  { key: "received", to: "/onboarding/replies", label: "Received", icon: Inbox },
] as const;

/**
 * The switch between the two pages of Emails, in place of their title. The reverse of PillNav (white, the chosen side
 * blue), so it does not look like the status views beside it. The fixed `layoutId` lets the blue side slide from one
 * page to the other.
 */
const EmailsSwitch = ({ current }: { current: (typeof PAGES)[number]["key"] }) => {
  const reduce = useReducedMotion();
  return (
    <>
      <h1 className="sr-only">{current === "sent" ? "Sent emails" : "Received emails"}</h1>
      <nav aria-label="Emails" className="inline-flex shrink-0 items-center rounded-full border border-brand-100 bg-white p-1 shadow-sm">
        {PAGES.map(({ key, to, label, icon: Icon }) => {
          const chosen = key === current;
          return (
            <Link
              key={key}
              to={to}
              aria-current={chosen ? "page" : undefined}
              className={`relative rounded-full px-4 py-1.5 text-base font-semibold ${chosen ? "!text-white" : "!text-slate-600 hover:!text-brand-700"}`}
            >
              {chosen && (
                <motion.span
                  layoutId="emails-switch"
                  transition={reduce ? { duration: 0 } : { type: "spring", bounce: 0, duration: 0.3 }}
                  className="absolute inset-0 rounded-full bg-brand-700"
                  aria-hidden="true"
                />
              )}
              <span className="relative flex items-center gap-2 leading-6">
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </span>
            </Link>
          );
        })}
      </nav>
    </>
  );
};

export default EmailsSwitch;
