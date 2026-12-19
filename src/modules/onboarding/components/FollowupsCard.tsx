import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Checkbox, Input, Modal, Select, Table, Tag } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { errorBody, errorText, formatDateTime } from "../format";
import { valueLabel } from "../meta";
import { airportQuery } from "../queries/airports";
import { answerSetKeys, followupsQuery } from "../queries/answerSets";
import { dashboardKeys } from "../queries/dashboard";
import { emailKeys } from "../queries/emails";
import type { AnswerSet, EmailDetail, FollowupItem, FollowupProblem, Meta, MetaQuestion } from "../types";
import ActionModal from "./ActionModal";
import EmailPreview from "./EmailPreview";

const NOTE_MAX = 500; // §11.10
const DISCARD_REASON_MAX = 500; // §3.1

/** The problems of §11.10, as the reviewer picks them (the email words them as §24.5). */
const PROBLEMS: { value: FollowupProblem; label: string }[] = [
  { value: "invalid_format", label: "Not in the expected format" },
  { value: "not_answered", label: "Not answered" },
  { value: "unclear", label: "Unclear, please confirm" },
  { value: "file_missing", label: "File missing or not accepted" },
];

const STATUSES: Record<string, { label: string; color: string }> = {
  awaiting_approval: { label: "Waiting for approval", color: "gold" },
  queued: { label: "Approved, waiting to send", color: "blue" },
  sending: { label: "Sending", color: "blue" },
  sent: { label: "Sent", color: "green" },
  failed: { label: "Could not be sent", color: "red" },
  unknown: { label: "Delivery not confirmed", color: "orange" },
  discarded: { label: "Discarded", color: "default" },
};

/** The 409 codes of §11.10-§11.13 in plain words; `wrong_state` keeps the server's message (it says why). */
const ERRORS: Record<string, string> = {
  stale: "Someone changed this follow-up meanwhile. Close this, then open it again.",
  followup_pending: "A follow-up on these answers is already waiting for approval.",
  not_mailable:
    "The airport cannot be emailed now: it is deleted, inactive or not contactable, or there is no usable address.",
  zoho_form_url_missing: "Airports answer through Zoho Forms, but the Zoho Forms link is not set in Settings.",
  company_details_missing: "The server's company details are missing, so no email can be written.",
};

/** One question row of the draft form. */
type Row = { checked: boolean; problem: FollowupProblem; position: number | null };

/** The questions the set marks low confidence (answers, contacts, bank accounts), pre-ticked in the form. */
const lowConfidence = (answerSet: AnswerSet, questions: MetaQuestion[]): Record<string, number | null> => {
  const found: Record<string, number | null> = {};
  const byAnswerKey = (key: string) => questions.find((q) => q.answerKeys.includes(key));
  for (const answer of answerSet.answers) {
    const question = answer.confidence === "low" ? byAnswerKey(answer.questionKey) : undefined;
    if (question) found[question.key] = null;
  }
  for (const [key, meta] of Object.entries(answerSet.contactMeta ?? {})) {
    const category = key.replace(/^contacts\./, "");
    const question = meta.confidence === "low" ? questions.find((q) => q.contactCategories.includes(category)) : undefined;
    if (question) found[question.key] = null;
  }
  for (const account of answerSet.bankAccounts) {
    const question = account.meta?.confidence === "low" ? questions.find((q) => q.bankPurpose === account.purpose) : undefined;
    if (!question) continue;
    // One uncertain account: that one; several (or the question uncertain otherwise): every account.
    found[question.key] = question.key in found ? null : account.position;
  }
  return found;
};

/** An approve or discard waiting for its modal, with the email's lockVersion read from GET /emails/{id}. */
type Pending = { kind: "approve" | "discard"; item: FollowupItem; lockVersion: number };

/**
 * PRD API §11.10-§11.13 (B75): on the airport's current confirmed answers, "Ask the airport" drafts a follow-up email
 * naming the questions that need attention; the drafts and sent follow-ups of the set are listed with their preview
 * (§10.3) and where they go, and a draft is approved (queued) or discarded here (`answers.review`).
 */
const FollowupsCard = ({ answerSet, meta, canReview }: { answerSet: AnswerSet; meta: Meta | null; canReview: boolean }) => {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [preview, setPreview] = useState<FollowupItem | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const questions = useMemo(() => meta?.questions ?? [], [meta]);

  // §11.10: follow-ups are drafted only on the airport's current confirmed answers.
  const { data: isCurrent = false } = useQuery({
    ...airportQuery(answerSet.airport.id),
    enabled: answerSet.status === "confirmed",
    select: (airport) => airport.currentAnswerSet?.id === answerSet.id,
  });
  const followups = useQuery(followupsQuery(answerSet.id));
  const items = followups.data ?? [];
  const loading = followups.isFetching;
  const error = actionError ?? (followups.error ? errorText(followups.error) : null);

  /** After a draft, approve or discard: the follow-ups, the emails (a follow-up is one) and the dashboard. */
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: answerSetKeys.followups(answerSet.id) }),
      queryClient.invalidateQueries({ queryKey: emailKeys.all }),
      queryClient.invalidateQueries({ queryKey: dashboardKeys.all }),
    ]);

  const openForm = () => {
    const low = lowConfidence(answerSet, questions);
    setRows(
      Object.fromEntries(
        questions.map((q) => [
          q.key,
          { checked: q.key in low, problem: "invalid_format" as FollowupProblem, position: low[q.key] ?? null },
        ]),
      ),
    );
    setNote("");
    setFormError(null);
    setFormOpen(true);
  };

  const setRow = (key: string, change: Partial<Row>) => setRows({ ...rows, [key]: { ...rows[key], ...change } });
  const chosen = questions.filter((q) => rows[q.key]?.checked);

  const draft = async () => {
    setSaving(true);
    setFormError(null);
    try {
      await pyservices.post(`/onboarding/answer-sets/${answerSet.id}/followups`, {
        items: chosen.map((q) => ({
          questionKey: q.key,
          problem: rows[q.key].problem,
          ...(q.bankPurpose && rows[q.key].position ? { position: rows[q.key].position } : {}),
        })),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      toast.success("Follow-up drafted. Check it and approve it to send.");
      setFormOpen(false);
      await refresh();
    } catch (err) {
      const code = errorBody(err)?.code;
      setFormError((code && ERRORS[code]) || errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const openAction = async (kind: Pending["kind"], item: FollowupItem) => {
    setOpening(item.id);
    setActionError(null);
    try {
      const { data } = await pyservices.get<EmailDetail>(`/onboarding/emails/${item.id}`);
      setPreview(null);
      setPending({ kind, item, lockVersion: data.lockVersion });
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setOpening(null);
    }
  };

  const submit = async (reason: string) => {
    if (!pending) return;
    const base = `/onboarding/followups/${pending.item.id}`;
    try {
      if (pending.kind === "approve") {
        await pyservices.post(`${base}/approve`, { lockVersion: pending.lockVersion });
        toast.success("Approved. It goes out in the next sending hours.");
      } else {
        await pyservices.post(`${base}/discard`, { reason, lockVersion: pending.lockVersion });
        toast.success("Follow-up discarded.");
      }
    } finally {
      await refresh();
    }
  };

  const waiting = items.some((item) => item.status === "awaiting_approval");
  const canDraft = canReview && answerSet.status === "confirmed" && isCurrent && !waiting;

  const goesTo = (item: FollowupItem) =>
    item.plannedAddresses ? (
      <div className="text-xs">
        <div>To: {item.plannedAddresses.to.join(", ") || "—"}</div>
        {item.plannedAddresses.cc.length > 0 && <div>CC: {item.plannedAddresses.cc.join(", ")}</div>}
      </div>
    ) : (
      <span>
        {item.recipients.to} To · {item.recipients.cc} CC
      </span>
    );

  const actions = (item: FollowupItem, size: "small" | "middle" = "small") =>
    canReview && item.status === "awaiting_approval" ? (
      <>
        <Button size={size} danger disabled={opening === item.id} onClick={() => openAction("discard", item)}>
          Discard
        </Button>
        <Button size={size} type="primary" loading={opening === item.id} onClick={() => openAction("approve", item)}>
          Approve
        </Button>
      </>
    ) : null;

  if (answerSet.status !== "confirmed" && !items.length) return null;

  return (
    <Card
      title="Follow-ups"
      extra={
        canDraft ? (
          <Button onClick={openForm} disabled={!questions.length}>
            Ask the airport
          </Button>
        ) : null
      }
    >
      <p className="mb-3 text-sm text-slate-500">
        Ask the airport about answers that were wrong, unclear or missing. The email names the questions, never the
        values, and is sent only after it is approved. Their answer arrives as new answers for review.
      </p>
      {error && <Alert type="error" showIcon message={error} className="!mb-3" closable onClose={() => setActionError(null)} />}
      <Table<FollowupItem>
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={items}
        pagination={false}
        scroll={{ x: true }}
        locale={{ emptyText: "No follow-ups yet." }}
        columns={[
          { title: "Drafted", dataIndex: "createdAt", className: "whitespace-nowrap", render: formatDateTime },
          {
            title: "Status",
            dataIndex: "status",
            render: (value: string) => {
              const status = STATUSES[value] ?? { label: valueLabel(value), color: "default" };
              return (
                <Tag color={status.color} className="!m-0">
                  {status.label}
                </Tag>
              );
            },
          },
          { title: "Goes to", key: "goesTo", render: (_, item) => goesTo(item) },
          {
            title: "",
            key: "actions",
            align: "right",
            render: (_, item) => (
              <span className="inline-flex flex-wrap justify-end gap-2">
                <Button size="small" onClick={() => setPreview(item)}>
                  Preview
                </Button>
                {actions(item)}
              </span>
            ),
          },
        ]}
      />

      <Modal
        open={formOpen}
        title={`Ask ${answerSet.airport.icaoCode} about their answers`}
        okText="Draft the email"
        okButtonProps={{ disabled: !chosen.length }}
        confirmLoading={saving}
        width={760}
        onOk={draft}
        onCancel={() => setFormOpen(false)}
        destroyOnHidden
      >
        <p className="mb-3 text-sm text-slate-500">
          Tick the questions to ask about. Questions marked as uncertain in these answers are ticked already.
        </p>
        <div className="max-h-[26rem] overflow-y-auto pr-1">
          {questions.map((q) => {
            const row = rows[q.key];
            if (!row) return null;
            return (
              <div key={q.key} className="flex flex-wrap items-center gap-2 border-b border-slate-100 py-2 last:border-0">
                <Checkbox className="min-w-0 flex-1" checked={row.checked} onChange={(e) => setRow(q.key, { checked: e.target.checked })}>
                  {q.shortLabel}
                </Checkbox>
                {row.checked && q.bankPurpose && q.maxAccounts && (
                  <Select
                    size="small"
                    className="w-36"
                    value={row.position ?? 0}
                    onChange={(value: number) => setRow(q.key, { position: value || null })}
                    options={[
                      { value: 0, label: "Every account" },
                      ...Array.from({ length: q.maxAccounts }, (_, i) => ({ value: i + 1, label: `Account ${i + 1}` })),
                    ]}
                  />
                )}
                {row.checked && (
                  <Select
                    size="small"
                    className="w-56"
                    value={row.problem}
                    onChange={(value: FollowupProblem) => setRow(q.key, { problem: value })}
                    options={PROBLEMS}
                  />
                )}
              </div>
            );
          })}
        </div>
        <label className="mt-3 block text-sm">
          Note to the airport (optional, no bank details)
          <Input.TextArea
            className="mt-1"
            rows={2}
            maxLength={NOTE_MAX}
            showCount
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        {formError && <Alert className="!mt-3" type="error" showIcon message={formError} />}
      </Modal>

      <Modal
        open={preview !== null}
        title={preview ? `${preview.airport.icaoCode}: ${preview.subject}` : ""}
        width={760}
        onCancel={() => setPreview(null)}
        destroyOnHidden
        footer={
          preview ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button onClick={() => setPreview(null)}>Close</Button>
              {actions(preview, "middle")}
            </div>
          ) : null
        }
      >
        {preview && (
          <>
            {preview.plannedAddresses && <div className="mb-2">{goesTo(preview)}</div>}
            <EmailPreview key={preview.id} emailId={preview.id} height="30rem" />
          </>
        )}
      </Modal>

      {pending?.kind === "approve" && (
        <ActionModal
          title={`Approve the follow-up to ${pending.item.airport.icaoCode}`}
          okText="Approve"
          reason="none"
          errorMessages={ERRORS}
          onSubmit={submit}
          onClose={() => setPending(null)}
        >
          <p className="text-sm">It goes out in the next sending hours.</p>
          {pending.item.plannedAddresses && goesTo(pending.item)}
        </ActionModal>
      )}
      {pending?.kind === "discard" && (
        <ActionModal
          title={`Discard the follow-up to ${pending.item.airport.icaoCode}`}
          okText="Discard"
          danger
          reasonMax={DISCARD_REASON_MAX}
          errorMessages={ERRORS}
          onSubmit={submit}
          onClose={() => setPending(null)}
        >
          <p className="text-sm">The airport is not emailed. The answers stay as they are.</p>
        </ActionModal>
      )}
    </Card>
  );
};

export default FollowupsCard;
