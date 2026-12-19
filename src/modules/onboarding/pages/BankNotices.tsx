import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Button, Modal, Table, Tag, Tooltip } from "antd";
import { Info } from "lucide-react";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { useCan } from "../access";
import ActionModal from "../components/ActionModal";
import EmailPreview from "../components/EmailPreview";
import PillNav from "../components/PillNav";
import { ANSWER_SET_SECTIONS } from "../flagLinks";
import { errorText, formatDateTime } from "../format";
import { optionLabel, useMeta, valueLabel } from "../meta";
import { bankNoticeKeys, bankNoticeListQuery } from "../queries/bankNotices";
import { dashboardKeys } from "../queries/dashboard";
import { emailKeys } from "../queries/emails";
import { historyKeys } from "../queries/history";
import type { BankNoticeItem, EmailDetail } from "../types";

const PAGE_SIZE = 50;
const DISCARD_REASON_MAX = 500; // §3.1

/** The notice statuses of §12.7 in words. */
const NOTICE_STATUSES: Record<string, { label: string; color: string }> = {
  awaiting_approval: { label: "Waiting for approval", color: "gold" },
  queued: { label: "Approved, waiting to send", color: "blue" },
  sending: { label: "Sending", color: "blue" },
  sent: { label: "Sent", color: "green" },
  failed: { label: "Could not be sent", color: "red" },
  unknown: { label: "Delivery not confirmed", color: "orange" },
  discarded: { label: "Discarded", color: "default" },
};

type View = "waiting" | "sending" | "sent" | "not_sent" | "all";

/** The tabs and the §12.7 statuses each one asks for. */
const VIEWS: { value: View; label: string; statuses: string[] }[] = [
  { value: "waiting", label: "Waiting for approval", statuses: ["awaiting_approval"] },
  { value: "sending", label: "Approved", statuses: ["queued", "sending"] },
  { value: "sent", label: "Sent", statuses: ["sent"] },
  { value: "not_sent", label: "Not sent", statuses: ["failed", "unknown", "discarded"] },
  { value: "all", label: "All", statuses: Object.keys(NOTICE_STATUSES) },
];

/** The 409 codes of §12.8 / §12.9 in plain words. */
const ACTION_ERRORS: Record<string, string> = {
  wrong_state: "This notice is no longer waiting for approval. Close this and look again.",
  not_mailable:
    "This airport cannot be emailed now: it is deleted, inactive or not contactable, or none of its main addresses works.",
};

/** "3 h ago", "2 days ago". */
const timeAgo = (value: string): string => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

/** An approve or discard waiting for its modal, with the email's lockVersion read from GET /emails/{id}. */
type Pending = { kind: "approve" | "discard"; notice: BankNoticeItem; lockVersion: number };

/**
 * PRD API §12.7 GET /bank-notices, the §10.3 preview (sandboxed HTML or text, B72), §12.8 approve and §12.9 discard (`bank_notices.approve`).
 * Tabs by status ("Waiting for approval" first, newest first); a row opens its preview.
 */
const BankNotices = () => {
  const can = useCan();
  const navigate = useNavigate();
  const { meta, metaError } = useMeta();
  const [view, setView] = useState<View>("waiting");
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [preview, setPreview] = useState<BankNoticeItem | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [opening, setOpening] = useState<string | null>(null); // the notice whose lockVersion is being read

  const queryClient = useQueryClient();
  // The shown page stays while the next one loads (a tab or page change).
  const {
    data: result,
    error: loadError,
    isFetching: loading,
    refetch,
  } = useQuery({
    ...bankNoticeListQuery({
      status: (VIEWS.find((item) => item.value === view)?.statuses ?? []).join(","),
      page,
      limit: PAGE_SIZE,
    }),
    placeholderData: keepPreviousData,
  });
  const error = actionError ?? (loadError ? errorText(loadError) : null);

  /** After an approve or discard: the notices, the emails (a notice is one), the history and the dashboard. */
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: bankNoticeKeys.all }),
      queryClient.invalidateQueries({ queryKey: emailKeys.all }),
      queryClient.invalidateQueries({ queryKey: historyKeys.all }),
      queryClient.invalidateQueries({ queryKey: dashboardKeys.all }),
    ]);

  const showPreview = (notice: BankNoticeItem) => setPreview(notice);

  const open = async (kind: Pending["kind"], notice: BankNoticeItem) => {
    setOpening(notice.id);
    setActionError(null);
    try {
      const { data } = await pyservices.get<EmailDetail>(`/onboarding/emails/${notice.id}`);
      setPreview(null);
      setPending({ kind, notice, lockVersion: data.lockVersion });
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setOpening(null);
    }
  };

  const submit = async (reason: string) => {
    if (!pending) return;
    const base = `/onboarding/bank-notices/${pending.notice.id}`;
    try {
      if (pending.kind === "approve") {
        await pyservices.post(`${base}/approve`, { lockVersion: pending.lockVersion });
        toast.success("Approved. It goes out in the next sending hours.");
      } else {
        await pyservices.post(`${base}/discard`, { reason, lockVersion: pending.lockVersion });
        toast.success("Notice discarded.");
      }
    } finally {
      await refresh();
    }
  };

  const canApprove = can("bank_notices.approve");
  const waiting = view === "waiting";
  const total = result?.total;
  const purposes = (notice: BankNoticeItem) => notice.purposes.map((purpose) => optionLabel(meta?.bankPurposes, purpose));

  const actions = (row: BankNoticeItem, size: "small" | "middle" = "small") =>
    canApprove && row.status === "awaiting_approval" ? (
      <>
        <Button size={size} danger disabled={opening === row.id} onClick={() => open("discard", row)}>
          Discard
        </Button>
        <Button size={size} type="primary" loading={opening === row.id} onClick={() => open("approve", row)}>
          Approve
        </Button>
      </>
    ) : null;

  return (
    <div className="p-4 md:p-6">
      {/* Title, the views in the middle, the actions on the right (as Emails). */}
      <div className="mb-5 mt-3 grid grid-cols-1 items-center gap-3 lg:grid-cols-[1fr_auto_1fr]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-800">
            Bank notices
            <Tooltip title="Emails telling an airport that a check of its bank account found a problem. Nothing is sent until someone approves it.">
              <Info size={16} className="ml-2 inline-block align-middle text-slate-400 hover:text-slate-600" />
            </Tooltip>
          </h1>
        </div>
        <div className="lg:justify-self-center">
          <PillNav<View>
            ariaLabel="Bank notices to show"
            value={view}
            options={VIEWS}
            onChange={(value) => {
              setPage(1);
              setView(value);
            }}
          />
        </div>
        <div className="lg:justify-self-end">
          <Button onClick={() => refetch()} loading={loading}>
            Refresh
          </Button>
        </div>
      </div>
      {error && <Alert type="error" showIcon message={error} className="!mb-4" closable onClose={() => setActionError(null)} />}
      {metaError && <Alert type="warning" showIcon message={metaError} className="!mb-4" />}
      {!!total && (
        <div className="mb-3 text-xs text-slate-500">
          {total} notice{total === 1 ? "" : "s"}, newest first
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <Table<BankNoticeItem>
          rowKey="id"
          loading={loading}
          dataSource={result?.items ?? []}
          scroll={{ x: true }}
          rowClassName="cursor-pointer"
          onRow={(row) => ({ onClick: () => showPreview(row) })}
          locale={{ emptyText: waiting ? "No notices waiting for approval." : "No notices here." }}
          pagination={{
            current: page,
            pageSize: PAGE_SIZE,
            total: total ?? 0,
            showSizeChanger: false,
            hideOnSinglePage: true,
            onChange: setPage,
            className: "!px-4",
          }}
          columns={[
            {
              title: "Airport",
              key: "airport",
              render: (_, row) => (
                <div>
                  <Link
                    to={`/onboarding/airports/${row.airport.id}`}
                    className="font-semibold"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {row.airport.icaoCode}
                  </Link>
                  <div className="text-slate-700">{row.airport.name}</div>
                </div>
              ),
            },
            {
              title: "Accounts with a problem",
              key: "purposes",
              render: (_, row) =>
                row.purposes.length ? (
                  <span className="inline-flex flex-wrap gap-1">
                    {purposes(row).map((label) => (
                      <Tag key={label} className="!m-0">
                        {label}
                      </Tag>
                    ))}
                  </span>
                ) : (
                  "—"
                ),
            },
            {
              title: "Status",
              dataIndex: "status",
              render: (value: string) => {
                const status = NOTICE_STATUSES[value] ?? { label: valueLabel(value), color: "default" };
                return (
                  <Tag color={status.color} className="!m-0">
                    {status.label}
                  </Tag>
                );
              },
            },
            {
              title: "Goes to",
              key: "recipients",
              className: "whitespace-nowrap",
              render: (_, row) => (
                <div>
                  <div>
                    {row.recipients.to} To · {row.recipients.cc} CC
                  </div>
                  {row.recipients.bounced > 0 && (
                    <div className="text-xs text-red-600">{row.recipients.bounced} bounced</div>
                  )}
                </div>
              ),
            },
            {
              title: "Drafted",
              dataIndex: "createdAt",
              className: "whitespace-nowrap",
              render: (value: string) => (
                <div>
                  <div>{formatDateTime(value)}</div>
                  <div className="text-xs text-slate-500">{timeAgo(value)}</div>
                </div>
              ),
            },
            {
              title: "",
              key: "actions",
              align: "right",
              render: (_, row) => (
                <span className="inline-flex flex-wrap justify-end gap-2" onClick={(event) => event.stopPropagation()}>
                  <Button size="small" onClick={() => showPreview(row)}>
                    Preview
                  </Button>
                  <Button size="small" onClick={() => navigate(`/onboarding/answer-sets/${row.answerSetId}#${ANSWER_SET_SECTIONS.bankAccounts}`)}>
                    Open answers
                  </Button>
                  {actions(row)}
                </span>
              ),
            },
          ]}
        />
      </div>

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
        {preview && <EmailPreview key={preview.id} emailId={preview.id} height="30rem" />}
      </Modal>

      {pending?.kind === "approve" && (
        <ActionModal
          title={`Approve the notice to ${pending.notice.airport.icaoCode}`}
          okText="Approve"
          reason="none"
          errorMessages={ACTION_ERRORS}
          onSubmit={submit}
          onClose={() => setPending(null)}
        >
          <p className="text-sm">
            It goes out in the next sending hours to {pending.notice.recipients.to} To and {pending.notice.recipients.cc} CC
            address{pending.notice.recipients.cc === 1 ? "" : "es"}.
          </p>
        </ActionModal>
      )}
      {pending?.kind === "discard" && (
        <ActionModal
          title={`Discard the notice to ${pending.notice.airport.icaoCode}`}
          okText="Discard"
          danger
          reasonMax={DISCARD_REASON_MAX}
          errorMessages={ACTION_ERRORS}
          onSubmit={submit}
          onClose={() => setPending(null)}
        >
          <p className="text-sm">The airport is not emailed. The answers and their bank checks stay as they are.</p>
        </ActionModal>
      )}
    </div>
  );
};

export default BankNotices;
