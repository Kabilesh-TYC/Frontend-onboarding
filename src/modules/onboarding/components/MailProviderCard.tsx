import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Input, Segmented, Select, Spin, Tag } from "antd";
import { ChevronDown } from "lucide-react";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { errorText, isStale, loadErrorText, textOrNull } from "../format";
import { CHECK_WAIT_MS, checkWaiting, mailAccountsQuery } from "../queries/settings";
import type { MailAccount, MailAccounts, MailProvider } from "../types";
import ActionModal from "./ActionModal";
import FormField from "./FormField";

const BASE = "/onboarding/mail-accounts";

const PROVIDER_NAMES: Record<MailProvider, string> = {
  gmail: "Gmail",
  microsoft: "Microsoft 365",
};

/** The hint behind the address field's info icon. */
const ADDRESS_HINTS: Record<MailProvider, string> = {
  gmail: "The Gmail address. Emails are sent from it and replies are read from it.",
  microsoft: "The mailbox, e.g. avex@simplyfly.aero. Emails are sent from it and replies are read from it.",
};

/** The not-set-up reasons of the API in plain words. */
const REASONS: Record<string, string> = {
  "no provider in use": "no provider is in use",
  "details incomplete": "the provider in use is missing some details",
  "secret unreadable": "the saved secret can't be read on this server",
  "provider not offered": "the provider in use is no longer offered on this server; put another one in use",
};

const STALE = {
  stale: "Someone else changed this account meanwhile. Close this, check the values shown and try again.",
};

/** A save from a panel, waiting for its confirmation. */
type Pending = { provider: MailProvider; body: Record<string, unknown> } | null;

/** A saved, complete account the server can read, not in use yet: Save puts it in use (also with nothing changed). */
const canGoLive = (account: MailAccount) => account.complete && !account.inUse && account.secretReadable !== false;

/**
 * PyServices B111: which mail service sends the emails and reads the replies, and its account details. Superadmins
 * only. Secrets are never shown again once saved: the field only replaces them. A switch takes effect at the worker's
 * next run (within a minute).
 */
const MailProviderCard = () => {
  const queryClient = useQueryClient();
  const result = useQuery(mailAccountsQuery());
  const [pending, setPending] = useState<Pending>(null);
  const data = result.data;

  const store = (next: MailAccounts) => queryClient.setQueryData(mailAccountsQuery().queryKey, next);

  /**
   * Save = save the details and, when they are ready, put the provider in use in the same request (`use`), so mail goes
   * out through it from the worker's next run, the queued emails included. On 409 `stale` the accounts are loaded
   * again and the modal shows why.
   */
  const submit = async (reason: string) => {
    if (!pending) return;
    const { provider, body } = pending;
    const name = PROVIDER_NAMES[provider];
    const wasInUse = data?.accounts.find((account) => account.provider === provider)?.inUse;
    let next: MailAccounts;
    try {
      next = (
        await pyservices.patch<MailAccounts>(`${BASE}/${provider}`, { ...body, use: true, reason: reason || null })
      ).data;
    } catch (err) {
      if (isStale(err)) await queryClient.invalidateQueries({ queryKey: mailAccountsQuery().queryKey });
      throw err;
    }
    store(next);
    if (wasInUse) toast.success(`${name} details saved.`);
    else if (next.inUse === provider)
      toast.success(`${name} saved and in use. Mail goes out through it from the worker's next run.`);
    else toast(`${name} details saved. Not in use yet: some details are missing.`);
    setPending(null);
  };

  const pendingAccount = pending ? data?.accounts.find((account) => account.provider === pending.provider) : undefined;
  const goesLive = !pendingAccount?.inUse;

  // The switch shows one provider's settings at a time; it starts on the provider in use. Choosing one here only
  // shows it: Save in the panel is what puts that provider in use (with a confirmation).
  const [picked, setPicked] = useState<MailProvider | null>(null);
  const inUse = data?.accounts.find((account) => account.inUse);
  // The server lists only the providers it offers, in its MAIL_PROVIDERS order (B112: Microsoft 365 first).
  const tabs = data?.accounts ?? [];
  const shown = tabs.find((account) => account.provider === picked) ?? inUse ?? tabs[0];
  // Development with nothing chosen writes emails to files: nothing to warn about. Anything else not set up is.
  const notSetUp = data && data.inUse !== "file" && data.notSetUpReason;
  // The card opens and closes from its header; closed until clicked, but open by itself while mail is not set up.
  const [open, setOpen] = useState<boolean | null>(null);
  const expanded = open ?? Boolean(notSetUp);

  return (
    <Card
      size="small"
      className="shadow-sm"
      title={
        <button
          type="button"
          className="flex w-full cursor-pointer items-center gap-2 text-left"
          aria-expanded={expanded}
          onClick={() => setOpen(!expanded)}
        >
          <ChevronDown size={16} className={`text-slate-500 transition-transform ${expanded ? "" : "-rotate-90"}`} />
          Mail provider
        </button>
      }
      styles={{ body: expanded ? undefined : { display: "none" } }}
    >
      <Spin spinning={result.isPending}>
        {result.error ? (
          <Alert type="error" showIcon message={loadErrorText(result.error)} />
        ) : (
          data && (
            <div className="grid gap-4 px-1 py-1">
              {notSetUp && (
                <Alert
                  type="error"
                  showIcon
                  message={`Mail is not set up: ${REASONS[notSetUp] ?? notSetUp}.`}
                  description="Emails wait in the queue and no replies are read until a provider is in use."
                />
              )}
              {tabs.length > 1 && (
                <Segmented
                  block
                  value={shown?.provider}
                  onChange={(value) => setPicked(value as MailProvider)}
                  options={tabs.map((account) => ({
                    value: account.provider,
                    label: (
                      <span className="inline-flex items-center gap-2 py-1">
                        {PROVIDER_NAMES[account.provider]}
                        {account.inUse && (
                          <Tag color="green" className="!m-0">
                            In use
                          </Tag>
                        )}
                      </span>
                    ),
                  }))}
                />
              )}
              {shown && (
                // Remounted after every save, so the form starts from the values just stored.
                <AccountPanel
                  key={`${shown.provider}-${shown.lockVersion ?? 0}`}
                  account={shown}
                  onSave={(body) => setPending({ provider: shown.provider, body })}
                  onChecked={store}
                />
              )}
            </div>
          )
        )}
      </Spin>

      {pending && (
        <ActionModal
          title={
            goesLive
              ? `Save and use ${PROVIDER_NAMES[pending.provider]}?`
              : `Save ${PROVIDER_NAMES[pending.provider]} details`
          }
          okText="Save"
          reason="optional"
          errorMessages={STALE}
          onSubmit={submit}
          onClose={() => setPending(null)}
        >
          <p className="mb-3 text-sm text-slate-600">
            {goesLive
              ? `From the worker's next run (within a minute) all emails, including those waiting in the queue, are sent from ${String(pending.body.address ?? "")} and replies are read from it.`
              : "The changes apply from the worker's next run."}{" "}
            {pending.body.secret ? "The new secret replaces the saved one and is never shown again. " : ""}
            The change is kept in the history.
          </p>
        </ActionModal>
      )}
    </Card>
  );
};

interface AccountPanelProps {
  account: MailAccount;
  onSave: (body: Record<string, unknown>) => void;
  onChecked: (next: MailAccounts) => void;
}

/** One provider's details: its form, Save (which also puts it in use) and Test connection. */
const AccountPanel = ({ account, onSave, onChecked }: AccountPanelProps) => {
  const { provider, check } = account;
  const [address, setAddress] = useState(account.address ?? "");
  const [tenantId, setTenantId] = useState(account.tenantId ?? "");
  const [clientId, setClientId] = useState(account.clientId ?? "");
  const [secret, setSecret] = useState("");
  const [folders, setFolders] = useState<string[]>(account.folders);
  // The toast of the test pressed here: it turns into the result, or into a warning if the worker never runs it.
  const testToast = useRef<string | null>(null);
  const testTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(testTimer.current), []); // leaving the page: no late warning

  useEffect(() => {
    const id = testToast.current;
    if (!id || check.requestedAt) return;
    testToast.current = null;
    if (check.ok) {
      const note = provider === "microsoft" ? " Sending is proved by the first email sent." : "";
      toast.success(`${PROVIDER_NAMES[provider]}: connection OK.${note}`, {
        id,
      });
    } else {
      toast.error(`${PROVIDER_NAMES[provider]}: connection failed (${check.error}).`, { id });
    }
  }, [check, provider]);

  const changed =
    secret !== "" ||
    address !== (account.address ?? "") ||
    tenantId !== (account.tenantId ?? "") ||
    clientId !== (account.clientId ?? "") ||
    folders.join("\n") !== account.folders.join("\n");

  const save = () =>
    onSave({
      address: textOrNull(address),
      ...(provider === "microsoft" ? { tenantId: textOrNull(tenantId), clientId: textOrNull(clientId) } : {}),
      ...(secret ? { secret } : {}),
      folders,
      lockVersion: account.lockVersion,
    });

  const test = async () => {
    const id = toast.loading("Testing the connection… the worker runs it within about 15 seconds.");
    try {
      onChecked((await pyservices.post<MailAccounts>(`${BASE}/${provider}/check`)).data);
    } catch (err) {
      toast.error(errorText(err), { id });
      return;
    }
    testToast.current = id;
    testTimer.current = window.setTimeout(() => {
      if (testToast.current !== id) return; // the result came
      testToast.current = null;
      toast.error(
        "The worker hasn't run the test. Check that pyservices-worker is running (restart it after an update), then test again.",
        { id, duration: 10_000 },
      );
    }, CHECK_WAIT_MS);
  };

  return (
    <section
      aria-label={PROVIDER_NAMES[provider]}
      className={`rounded-lg p-4 ring-1 ${account.inUse ? "ring-green-300" : "ring-slate-200"}`}
    >
      <div className="grid gap-3">
        <FormField label={provider === "gmail" ? "Gmail address" : "Mailbox"} hint={ADDRESS_HINTS[provider]}>
          <Input className="!mt-1" value={address} onChange={(event) => setAddress(event.target.value)} />
        </FormField>
        {provider === "microsoft" && (
          <>
            <FormField label="Tenant ID">
              <Input className="!mt-1" value={tenantId} onChange={(event) => setTenantId(event.target.value)} />
            </FormField>
            <FormField label="Client ID" hint="The app registration's Application (client) ID.">
              <Input className="!mt-1" value={clientId} onChange={(event) => setClientId(event.target.value)} />
            </FormField>
          </>
        )}
        <FormField
          label={account.secretSet ? "Replace secret" : provider === "gmail" ? "App password" : "Client secret"}
        >
          <Input.Password
            className="!mt-1"
            value={secret}
            autoComplete="new-password"
            placeholder={account.secretSet ? "••••••••" : undefined}
            onChange={(event) => setSecret(event.target.value)}
          />
          {account.secretReadable === false && (
            <Alert
              className="!mt-2"
              type="warning"
              showIcon
              message="The saved secret can't be read on this server. Enter it again."
            />
          )}
        </FormField>
        <FormField label="Folders to read">
          <Select
            mode="tags"
            className="!mt-1 w-full"
            value={folders}
            open={false}
            tokenSeparators={[","]}
            placeholder="Press Enter after each"
            onChange={(next: string[]) => setFolders(next)}
          />
        </FormField>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="primary" disabled={!changed && !canGoLive(account)} onClick={save}>
          Save
        </Button>
        <Button disabled={!account.complete || changed || checkWaiting(check.requestedAt)} onClick={test}>
          Test connection
        </Button>
      </div>
    </section>
  );
};

export default MailProviderCard;
