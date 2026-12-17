import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Alert, Button, Card, Checkbox, Collapse, Select, Spin, Tooltip } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { useCan } from "../access";
import BackButton from "../components/BackButton";
import ActionModal from "../components/ActionModal";
import InfoRow from "../components/InfoRow";
import StatusTag from "../components/StatusTag";
import { errorText, formatBytes, formatDateTime } from "../format";
import {
  ANSWER_SET_STATUSES,
  FORWARD_OUTCOMES,
  labelOf,
  MATCH_STATUSES,
  PARSE_METHODS,
  PROCESSING_STATUSES,
  REPLY_KINDS,
} from "../labels";
import { optionLabel, useMeta, valueLabel } from "../meta";
import { getRaw } from "../raw";
import type { AirportListItem, EmailListItem, Page, ReplyDetail as Reply } from "../types";

type Pending = "assign" | "ignore" | "reprocess";
type Choice = { value: string; label: string };

const SEARCH_DELAY_MS = 300;

/** How the reply was tied to its airport (ck_oie_matched_by). */
const MATCHED_BY: Record<string, string> = {
  token: "By the code in the reply address",
  in_reply_to: "As a reply to one of our emails",
  sender: "By the sender's address",
  admin: "By hand",
};

/** Why an attachment was not saved (the inbox reader's `reason`). */
const SKIP_REASONS: Record<string, string> = {
  type: "file type not accepted",
  size: "too large",
};

const AI_RESULTS: Record<string, string> = { success: "read it", error: "failed", skipped_budget: "skipped, budget used up" };

const PROVIDERS: Record<string, string> = { openai: "OpenAI", anthropic: "Anthropic" };

/** The 409 / 410 codes of §14.5 to §14.7 in plain words. */
const ACTION_ERRORS: Record<string, string> = {
  answer_set_exists: "Its answers are waiting for review. Confirm or reject them first.",
  content_deleted: "The text of this email was deleted after the keep period, so it cannot be read again.",
  wrong_state: "This cannot be done for this email now. Close this and look again.",
};

/** Why a forward request sent nothing (B66). */
const FORWARD_REFUSED: Record<string, string> = {
  forwarding_off: "Forwarding is switched off in the settings, so nothing was sent.",
  airport_not_mailable: "The airport cannot be emailed now (deleted, inactive or not contactable), so nothing was sent.",
  no_open_cycle: "The airport is not waiting for answers now, so nothing was sent.",
  no_address: "No email address was found in the message.",
};

/** "[Gmail]/All Mail" → "All Mail". */
const folderName = (folder: string): string => folder.replace(/^\[Gmail\]\//, "");

const AddressList = ({ addresses }: { addresses: string[] }) =>
  addresses.length ? (
    <span className="block">
      {addresses.map((address) => (
        <span key={address} className="block break-all">
          {address}
        </span>
      ))}
    </span>
  ) : (
    <>—</>
  );

/**
 * PRD API §14.2 GET /replies/{id}; §14.3 the text body (`answers.review`, never format=html); §14.5 assign, §14.6
 * ignore and §14.7 reprocess (`replies.match`, reason, lockVersion). Only the actions §14.5–14.7 allow for the reply's
 * state are offered: no assign for a bounce, no ignore once ignored or while its answers wait for review, read again
 * only when matched, with its text kept and no answers waiting.
 */
const ReplyDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const can = useCan();
  const { meta } = useMeta();
  const [reply, setReply] = useState<Reply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState<string | null>(null);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [bodyLoading, setBodyLoading] = useState(false);
  const [warnings, setWarnings] = useState<NonNullable<Reply["warnings"]>>([]);

  const [pending, setPending] = useState<Pending | null>(null);
  const [airportId, setAirportId] = useState<string | null>(null);
  const [airportOptions, setAirportOptions] = useState<Choice[]>([]);
  const [emailId, setEmailId] = useState<string | null>(null);
  const [emailOptions, setEmailOptions] = useState<Choice[]>([]);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [asReply, setAsReply] = useState(false);
  const searchTimer = useRef<number | undefined>(undefined);
  const searchSeq = useRef(0);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const { data } = await pyservices.get<Reply>(`/onboarding/replies/${id}`);
      setReply(data);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => () => window.clearTimeout(searchTimer.current), []);

  const base = `/onboarding/replies/${id}`;

  const showText = async () => {
    setBodyLoading(true);
    setBodyError(null);
    try {
      const response = await getRaw<string>(`${base}/body`, "text", { format: "text" });
      setBody(response.data);
    } catch (err) {
      setBodyError(errorText(err));
    } finally {
      setBodyLoading(false);
    }
  };

  const open = (next: Pending) => {
    setPending(next);
    setAirportId(null);
    setAirportOptions([]);
    setEmailId(null);
    setEmailOptions([]);
    setLookupError(null);
    setAsReply(false);
  };

  /** GET /airports?q=…&limit=20, debounced; only the newest answer is used. */
  const searchAirports = (text: string) => {
    window.clearTimeout(searchTimer.current);
    const q = text.trim().slice(0, 100);
    if (!q) return;
    searchTimer.current = window.setTimeout(async () => {
      const seq = ++searchSeq.current;
      try {
        const { data } = await pyservices.get<Page<AirportListItem>>("/onboarding/airports", { params: { q, limit: 20 } });
        if (seq !== searchSeq.current) return;
        setAirportOptions(data.items.map((airport) => ({ value: airport.id, label: `${airport.icaoCode} · ${airport.name}` })));
        setLookupError(null);
      } catch (err) {
        if (seq === searchSeq.current) setLookupError(errorText(err));
      }
    }, SEARCH_DELAY_MS);
  };

  /** The airport's request and reminder emails (GET /emails, newest first) for the optional email. */
  const chooseAirport = async (value: string | null) => {
    setAirportId(value);
    setEmailId(null);
    setEmailOptions([]);
    if (!value) return;
    try {
      const { data } = await pyservices.get<Page<EmailListItem>>("/onboarding/emails", {
        params: { airportId: value, kind: "request,reminder", limit: 20 },
      });
      setEmailOptions(
        data.items.map((email) => ({
          value: email.id,
          label: `${valueLabel(email.kind)}: ${
            email.sentAt ? `sent ${formatDateTime(email.sentAt)}` : optionLabel(meta?.emailStatuses, email.status)
          }`,
        }))
      );
      setLookupError(null);
    } catch (err) {
      setLookupError(errorText(err));
    }
  };

  const submit = async (reason: string) => {
    if (!reply) return;
    const lockVersion = reply.lockVersion;
    try {
      if (pending === "assign") {
        const { data } = await pyservices.post<Reply>(`${base}/assign`, { airportId, emailId, reason, lockVersion });
        setWarnings(data.warnings ?? []);
        toast.success("Matched. Its answers are read in the next mailbox check.");
      } else if (pending === "ignore") {
        await pyservices.post(`${base}/ignore`, { reason, lockVersion });
        toast.success("Reply ignored.");
      } else {
        await pyservices.post(`${base}/reprocess`, { reason, lockVersion, ...(asReply ? { kind: "reply" } : {}) });
        toast.success("Its answers are read again in the next mailbox check.");
      }
    } finally {
      await load();
    }
  };

  const canMatch = can("replies.match");
  const newestSet = reply?.answerSets.length
    ? [...reply.answerSets].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    : null;
  const waitingForReview = newestSet?.status === "needs_review";
  const matched = reply?.matchStatus === "matched";
  const waitingTip = waitingForReview ? "Its answers are waiting for review. Confirm or reject them first." : undefined;

  const actions = reply && canMatch && (
    <div className="flex flex-wrap gap-2">
      {reply.kind !== "bounce" && reply.kind !== "forward_request" && (
        <Button type={matched ? "default" : "primary"} onClick={() => open("assign")}>
          {matched ? "Move to another airport" : "Match to an airport"}
        </Button>
      )}
      {matched && !reply.contentDeleted && (
        <Tooltip title={waitingTip}>
          <Button disabled={waitingForReview} onClick={() => open("reprocess")}>
            Read again
          </Button>
        </Tooltip>
      )}
      {reply.matchStatus !== "ignored" && (
        <Tooltip title={waitingTip}>
          <Button danger disabled={waitingForReview} onClick={() => open("ignore")}>
            Ignore
          </Button>
        </Tooltip>
      )}
    </div>
  );

  return (
    <div className="p-4 md:p-6">
      {!reply && <BackButton to="/onboarding/replies" label="all replies" />}
      {error && <Alert type="error" showIcon message={error} className="!my-4" />}
      {warnings.map((warning) => (
        <Alert
          key={warning.answerSetId}
          type="warning"
          showIcon
          closable
          className="!my-4"
          onClose={() => setWarnings([])}
          message={
            warning.code === "confirmed_answer_set_stays" ? (
              <span>
                The answers already confirmed from this reply stay with the first airport.{" "}
                <Link to={`/onboarding/answer-sets/${warning.answerSetId}`}>Open those answers</Link>
              </span>
            ) : (
              valueLabel(warning.code)
            )
          }
        />
      ))}
      <Spin spinning={loading && !reply}>
        {reply && (
          <div className="mt-2 grid min-w-0 gap-4 [&>*]:min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-xl font-semibold text-slate-800">{reply.subject || "(no subject)"}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <StatusTag list={REPLY_KINDS} value={reply.kind} />
                  <StatusTag list={MATCH_STATUSES} value={reply.matchStatus} />
                  <span>
                    From {reply.fromName || reply.fromAddress} · received {formatDateTime(reply.receivedAt)}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                {actions}
                <BackButton to="/onboarding/replies" label="all replies" inline />
              </div>
            </div>
            {reply.ignored && (
              // B84: who ignored the reply, when and why (from the change history).
              <Alert
                type="info"
                showIcon
                message={
                  <span>
                    Ignored{reply.ignored.by ? ` by ${reply.ignored.by.name ?? "an admin"}` : " by the system"} on{" "}
                    {formatDateTime(reply.ignored.at)}
                  </span>
                }
                description={
                  reply.ignored.reason ? (
                    <span className="whitespace-pre-line">{reply.ignored.reason}</span>
                  ) : (
                    <span className="text-slate-500">No reason was given.</span>
                  )
                }
              />
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="Email" size="small" className="shadow-sm">
                <InfoRow label="From">
                  {reply.fromName && <span className="block">{reply.fromName}</span>}
                  <span className="block break-all text-xs text-slate-500">{reply.fromAddress}</span>
                </InfoRow>
                <InfoRow label="To">
                  <AddressList addresses={reply.toAddresses} />
                </InfoRow>
                <InfoRow label="CC">
                  <AddressList addresses={reply.ccAddresses} />
                </InfoRow>
                <InfoRow label="Received">{formatDateTime(reply.receivedAt)}</InfoRow>
                <InfoRow label="Folder">{reply.folder ? folderName(reply.folder) : "—"}</InfoRow>
                <InfoRow label="Attachments">
                  {reply.attachments.length || reply.skippedAttachments.length ? (
                    <span className="block">
                      {reply.attachments.map((file) => (
                        <span key={file.id} className="block">
                          {file.originalFilename}{" "}
                          <span className="text-xs font-normal text-slate-500">{formatBytes(file.sizeBytes)}</span>
                        </span>
                      ))}
                      {reply.skippedAttachments.map((file, index) => (
                        <span key={`${file.filename}-${index}`} className="block text-slate-500">
                          {file.filename}{" "}
                          <span className="text-xs font-normal">
                            not saved, {SKIP_REASONS[file.reason] ?? valueLabel(file.reason).toLowerCase()}
                          </span>
                        </span>
                      ))}
                    </span>
                  ) : (
                    "None"
                  )}
                </InfoRow>
                {reply.contentDeleted && (
                  <InfoRow label="Text">Deleted after the keep period</InfoRow>
                )}
              </Card>

              <Card title="Airport" size="small" className="shadow-sm">
                <InfoRow label="Airport">
                  {reply.airport ? (
                    <Link to={`/onboarding/airports/${reply.airport.id}`}>
                      {reply.airport.icaoCode} · {reply.airport.name}
                    </Link>
                  ) : (
                    <StatusTag list={MATCH_STATUSES} value={reply.matchStatus} />
                  )}
                </InfoRow>
                <InfoRow label="How it was matched">
                  {reply.matchedBy ? (MATCHED_BY[reply.matchedBy] ?? valueLabel(reply.matchedBy)) : "Not matched yet"}
                  {reply.matchedByUser?.name && (
                    <span className="block text-xs font-normal text-slate-500">by {reply.matchedByUser.name}</span>
                  )}
                </InfoRow>
                <InfoRow label="Answers our email">
                  {reply.matchedEmailId ? (
                    <Link to={`/onboarding/emails/${reply.matchedEmailId}`}>Open the email</Link>
                  ) : (
                    "—"
                  )}
                </InfoRow>
              </Card>
            </div>

            {reply.kind === "forward_request" ? (
              <Card title="Forward request" size="small" className="shadow-sm">
                <p className="mb-3 text-sm text-slate-500">
                  The airport pressed Forward to a Colleague. Each address typed in it is added as a CC recipient and
                  gets the request by email.
                </p>
                {!reply.forwardResult ? (
                  <div className="text-sm text-slate-500">
                    {reply.processingStatus === "failed"
                      ? "It could not be handled."
                      : matched
                        ? "Handled in the next mailbox check."
                        : "Not handled: it could not be matched to one of our emails."}
                  </div>
                ) : (
                  <>
                    {reply.forwardResult.refused && (
                      <Alert
                        type="warning"
                        showIcon
                        className="!mb-3"
                        message={FORWARD_REFUSED[reply.forwardResult.refused] ?? valueLabel(reply.forwardResult.refused)}
                      />
                    )}
                    {reply.forwardResult.addresses.length > 0 && (
                      <div className="divide-y divide-slate-100">
                        {reply.forwardResult.addresses.map((item) => (
                          <div key={item.address} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                            <span className="min-w-0 break-all">{item.address}</span>
                            <span className="flex items-center gap-2">
                              <StatusTag list={FORWARD_OUTCOMES} value={item.outcome} />
                              {item.emailId && (
                                <Link to={`/onboarding/emails/${item.emailId}`}>Open the email</Link>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </Card>
            ) : (
              <Card title="Reading the answers" size="small" className="shadow-sm">
                <div className="grid gap-x-8 lg:grid-cols-2">
                  <div>
                    <InfoRow label="Status">
                      <StatusTag list={PROCESSING_STATUSES} value={reply.processingStatus} />
                      {reply.processingError && (
                        <span className="mt-1 block text-xs font-normal text-red-600">{reply.processingError}</span>
                      )}
                    </InfoRow>
                    <InfoRow label="Read by">
                      {reply.parseMethod ? labelOf(PARSE_METHODS, reply.parseMethod).label : "—"}
                      {reply.rulesFieldsFound !== null && (
                        <span className="block text-xs font-normal text-slate-500">
                          {reply.rulesFieldsFound} answer{reply.rulesFieldsFound === 1 ? "" : "s"} found by the rules
                        </span>
                      )}
                    </InfoRow>
                    <InfoRow label="AI">
                      {reply.aiCall ? (
                        <>
                          {PROVIDERS[reply.aiCall.provider] ?? valueLabel(reply.aiCall.provider)} · {reply.aiCall.model},{" "}
                          {AI_RESULTS[reply.aiCall.status] ?? valueLabel(reply.aiCall.status).toLowerCase()}
                          {reply.aiCall.estimatedCostUsd !== null && (
                            <span className="block text-xs font-normal text-slate-500">
                              cost ${reply.aiCall.estimatedCostUsd.toFixed(reply.aiCall.estimatedCostUsd < 0.01 ? 4 : 2)}
                            </span>
                          )}
                        </>
                      ) : (
                        "Not used"
                      )}
                    </InfoRow>
                  </div>
                  <div>
                    <div className="py-2 text-sm text-slate-500">Answers from this reply</div>
                    {reply.answerSets.length ? (
                      <div className="divide-y divide-slate-100">
                        {reply.answerSets.map((set) => (
                          <div key={set.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                            <span className="flex items-center gap-2">
                              <StatusTag list={ANSWER_SET_STATUSES} value={set.status} />
                              <span className="text-slate-500">{formatDateTime(set.createdAt)}</span>
                            </span>
                            <Button
                              size="small"
                              type={set.status === "needs_review" ? "primary" : "default"}
                              onClick={() => navigate(`/onboarding/answer-sets/${set.id}`)}
                            >
                              {set.status === "needs_review" ? "Review" : "Open"}
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-sm text-slate-500">None yet.</div>
                    )}
                  </div>
                </div>
              </Card>
            )}

            {can("answers.review") && !reply.contentDeleted && (
              <Card
                title="Text of the email"
                size="small"
                className="shadow-sm"
                extra={
                  <Button size="small" loading={bodyLoading} onClick={showText}>
                    {body === null ? "Show text" : "Load again"}
                  </Button>
                }
              >
                {bodyError && <Alert type="error" showIcon message={bodyError} />}
                {body !== null ? (
                  <pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded bg-slate-50 p-3 font-sans text-sm">
                    {body}
                  </pre>
                ) : (
                  !bodyError && <div className="text-sm text-slate-500">Hidden until you ask for it.</div>
                )}
              </Card>
            )}

            <Collapse
              size="small"
              expandIcon={({ isActive }) => (
                <span className="inline-block w-3 text-center text-slate-500">{isActive ? "−" : "+"}</span>
              )}
              items={[
                {
                  key: "headers",
                  label: <span className="text-sm text-slate-500">Technical details</span>,
                  children: (
                    <div className="text-xs">
                      <InfoRow label="Message ID">
                        <span className="break-all font-mono text-xs font-normal">{reply.messageId}</span>
                      </InfoRow>
                      <InfoRow label="In reply to">
                        <span className="break-all font-mono text-xs font-normal">{reply.inReplyTo ?? "—"}</span>
                      </InfoRow>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        )}
      </Spin>

      {pending === "assign" && (
        <ActionModal
          title={matched ? "Move the reply to another airport" : "Match the reply to an airport"}
          okText={matched ? "Move" : "Match"}
          okDisabled={!airportId}
          errorMessages={ACTION_ERRORS}
          onSubmit={submit}
          onClose={() => setPending(null)}
        >
          {matched && newestSet && (
            <Alert
              type="info"
              showIcon
              className="!mb-3"
              message={
                newestSet.status === "needs_review"
                  ? "Its answers waiting for review are rejected, and the reply is read again for the new airport."
                  : "The reply is read again for the new airport."
              }
            />
          )}
          <label className="mb-3 block text-sm">
            Airport
            <Select
              showSearch
              allowClear
              className="!mt-1 !block w-full"
              placeholder="Type an ICAO code or a name"
              filterOption={false}
              value={airportId ?? undefined}
              options={airportOptions}
              onSearch={searchAirports}
              onChange={(value: string | undefined) => chooseAirport(value ?? null)}
              notFoundContent={null}
            />
          </label>
          <label className="mb-3 block text-sm">
            Which of our emails it answers (optional)
            <Select
              allowClear
              className="!mt-1 !block w-full"
              placeholder={airportId ? "Not sure" : "Choose the airport first"}
              disabled={!airportId}
              value={emailId ?? undefined}
              options={emailOptions}
              onChange={(value: string | undefined) => setEmailId(value ?? null)}
            />
          </label>
          {lookupError && <Alert type="error" showIcon message={lookupError} className="!mb-3" />}
        </ActionModal>
      )}
      {pending === "ignore" && (
        <ActionModal
          title="Ignore the reply"
          okText="Ignore"
          danger
          errorMessages={ACTION_ERRORS}
          onSubmit={submit}
          onClose={() => setPending(null)}
        >
          <p className="text-sm">It stays in the list under Ignored and can be matched later.</p>
        </ActionModal>
      )}
      {pending === "reprocess" && reply && (
        <ActionModal
          title="Read the reply again"
          okText="Read again"
          errorMessages={ACTION_ERRORS}
          onSubmit={submit}
          onClose={() => setPending(null)}
        >
          <p className="text-sm">
            {reply.kind === "forward_request"
              ? "It is handled again in the next mailbox check: addresses that are already recipients are skipped."
              : "Its answers are read again in the next mailbox check, with AI if the rules find too few."}
          </p>
          {reply.kind !== "reply" && (
            <Checkbox className="!mt-2" checked={asReply} onChange={(event) => setAsReply(event.target.checked)}>
              {reply.kind === "forward_request"
                ? "Read it as a reply with answers instead"
                : "This is a real reply, not an automatic one"}
            </Checkbox>
          )}
        </ActionModal>
      )}
    </div>
  );
};

export default ReplyDetail;
