import type { RecipientCounts } from "./types";

/**
 * A bounce reason in plain words. The stored reason is the mail server's own text (its Diagnostic-Code, kept as it
 * came); this reads the standard enhanced status code in it first (RFC 3463, the same with Gmail, Microsoft 365 and
 * others), then a few well-known phrases for servers that leave the code out (Gmail's "domain not found" has none).
 */
type BounceKind = "domain" | "mailbox" | "disabled" | "full" | "refused" | "other";

const CODE_KINDS: [RegExp, BounceKind][] = [
  [/^5\.1\.2$|^5\.4\.310$|^5\.4\.4$/, "domain"],
  [/^5\.1\.(1|10|0|3|6)$/, "mailbox"],
  [/^5\.2\.1$/, "disabled"],
  [/^5\.2\.2$/, "full"],
  [/^5\.7\.\d+$/, "refused"],
];

const PHRASE_KINDS: [RegExp, BounceKind][] = [
  [/nxdomain|domain name not found|dns domain .* does not exist|host or domain name not found|no mx record/i, "domain"],
  [/mailbox (is )?full|over quota|quota exceeded|insufficient storage/i, "full"],
  [/(account|mailbox) (is )?(disabled|inactive|suspended)/i, "disabled"],
  [/user unknown|no such user|unknown user|recipient not found|address not found|does not exist|mailbox unavailable|invalid recipient/i, "mailbox"],
  [/spam|blocked|blacklist|policy|access denied|not authori[sz]ed/i, "refused"],
];

const kindOf = (reason: string | null): BounceKind => {
  if (!reason) return "other";
  for (const code of reason.match(/\b5\.\d{1,3}\.\d{1,3}\b/g) ?? []) {
    const found = CODE_KINDS.find(([pattern]) => pattern.test(code));
    if (found) return found[1];
  }
  return PHRASE_KINDS.find(([pattern]) => pattern.test(reason))?.[1] ?? "other";
};

/** One sentence a non-technical reader can act on; "Not delivered." when the reason isn't one of the known kinds. */
export const bounceWords = (reason: string | null, address: string): string => {
  const domain = address.split("@")[1] ?? address;
  switch (kindOf(reason)) {
    case "domain":
      return `The domain ${domain} doesn't exist or can't receive email. Check the address for a typo.`;
    case "mailbox":
      return `There is no mailbox ${address}. The person may have left, or the address is wrong.`;
    case "disabled":
      return "This mailbox is switched off and no longer accepts email.";
    case "full":
      return "Their mailbox is full. Try again later or use another address.";
    case "refused":
      return "Their mail server refused the email (blocked by their rules or taken as spam).";
    default:
      return "Not delivered.";
  }
};

/**
 * An email's status for its tag: a sent email whose addresses bounced shows that instead of "Sent" (bounces are kept per
 * address and the email itself stays `sent`, M11). `to` and `cc` here are the addresses it went to.
 */
export const emailBounceStatus = (
  status: string,
  recipients: RecipientCounts,
): { label: string; color: string } | null => {
  if (status !== "sent" || recipients.bounced === 0) return null;
  return recipients.bounced >= recipients.to + recipients.cc
    ? { label: "Bounced", color: "red" }
    : { label: "Partly bounced", color: "orange" };
};
