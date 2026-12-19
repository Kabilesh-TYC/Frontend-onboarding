import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "react-router-dom";
import { Alert, Button, Card, Checkbox, Input, Modal, Space, Spin, Tooltip } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { useCan } from "../access";
import { LOW_CONFIDENCE_ROW } from "../components/AnswerSections";
import BackButton from "../components/BackButton";
import FollowupsCard from "../components/FollowupsCard";
import FlagTags from "../components/FlagTags";
import RecipientFormModal from "../components/RecipientFormModal";
import InfoRow from "../components/InfoRow";
import AnswerSetSections from "../components/AnswerSetSections";
import StatusTag from "../components/StatusTag";
import { ANSWER_SET_SECTIONS, answerSetFlagLinks } from "../flagLinks";
import { errorBody, errorText, formatDateTime } from "../format";
import { ANSWER_SET_STATUSES, CHANNELS, labelOf, PARSE_METHODS } from "../labels";
import { answerLabel, purposeLabel, useMeta } from "../meta";
import { airportKeys } from "../queries/airports";
import { answerSetKeys, answerSetQuery } from "../queries/answerSets";
import { dashboardKeys } from "../queries/dashboard";
import type { BankAccountMasked, Comparison } from "../types";

/** What the received answers are compared with (§4.5 `comparison.against`): said after that set's version. */
const AGAINST_TEXT: Record<Comparison["against"], string> = {
  current: "in use now",
  previous: "the one before",
  answer_set: "the one these were edited from",
};

/** A name mismatch blocks confirm until acknowledged (PRD API §11.5). */
const needsAck = (account: BankAccountMasked) =>
  account.validation.status === "name_mismatch" && !account.validation.mismatchAck;

/**
 * PRD API §11.3 — GET /answer-sets/{id} with the comparison against the current set; §11.5 confirm (with mismatch
 * acknowledgements) and §11.6 reject. Every key the API sends is shown with its label from GET /meta or labels.ts.
 * Bank values arrive masked; with `bank.reveal` each can be revealed (§12.2, B53). The answer, contact, bank and
 * attachment sections are shared with the airport page (AnswerSections, B68), here with the comparison and review parts.
 * Confirmed answers get the Follow-ups card (§11.10-§11.13, B75).
 */
const AnswerSetDetail = () => {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const location = useLocation();
  const { meta } = useMeta();
  const queryClient = useQueryClient();
  const { data: loaded, error: loadError, isPending } = useQuery({ ...answerSetQuery(id ?? ""), enabled: Boolean(id) });
  const answerSet = loaded ?? null;
  const error = loadError ? errorText(loadError) : null;

  const [ackReasons, setAckReasons] = useState<Record<string, string>>({});
  const [ackRequiredIds, setAckRequiredIds] = useState<string[]>([]);
  const [acknowledgeDataChanged, setAcknowledgeDataChanged] = useState(false);
  const [confirmReason, setConfirmReason] = useState("");
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const [addingContact, setAddingContact] = useState(false); // B102: the sender as a contact of the airport
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reviewNote, setReviewNote] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);

  // After a confirm, reject or correction: this set and the queue, its airport's page and the dashboard counts.
  const airportId = answerSet?.airport.id;
  const refresh = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: answerSetKeys.all }),
        airportId && queryClient.invalidateQueries({ queryKey: airportKeys.detail(airportId) }),
        queryClient.invalidateQueries({ queryKey: airportKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.all }),
      ]).then(() => undefined),
    [queryClient, airportId],
  );

  // The set these answers are compared with, for when and how it came in (the Summary's "Compared with"); without it
  // the row falls back to its plain wording.
  const againstId = answerSet?.comparison?.againstAnswerSetId ?? null;
  const { data: against = null } = useQuery({ ...answerSetQuery(againstId ?? ""), enabled: Boolean(againstId) });

  // A flag link scrolls once the set is shown: #bank-accounts and #review to their card, #to-check to the first
  // low-confidence row (answers or contacts, both marked LOW_CONFIDENCE_ROW). location.key makes a second click on the
  // same flag scroll again.
  const sectionId = location.hash.slice(1);
  const ready = answerSet !== null;
  useEffect(() => {
    if (!ready || !sectionId) return;
    if (sectionId === ANSWER_SET_SECTIONS.toCheck) {
      document.querySelector(`tr.${LOW_CONFIDENCE_ROW}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [ready, sectionId, location.key]);

  const confirm = async () => {
    if (!answerSet) return;
    const bankMismatchAcks = Object.entries(ackReasons)
      .map(([bankAccountId, reason]) => ({ bankAccountId, reason: reason.trim() }))
      .filter((ack) => ack.reason);
    setConfirming(true);
    setConfirmError(null);
    try {
      await pyservices.post(`/onboarding/answer-sets/${answerSet.id}/confirm`, {
        lockVersion: answerSet.lockVersion,
        ...(bankMismatchAcks.length ? { bankMismatchAcks } : {}),
        ...(acknowledgeDataChanged ? { acknowledgeDataChanged: true } : {}),
        ...(confirmReason.trim() ? { reason: confirmReason.trim() } : {}),
      });
      toast.success("Answers confirmed.");
      setAckReasons({});
      setAckRequiredIds([]);
      setConfirmReason("");
      await refresh();
    } catch (err) {
      const body = errorBody(err);
      if (body?.code === "mismatch_ack_required") {
        setAckRequiredIds((body.details ?? []).map((detail) => String(detail.bankAccountId)));
      }
      setConfirmError(errorText(err));
    } finally {
      setConfirming(false);
    }
  };

  const reject = async () => {
    if (!answerSet) return;
    setRejecting(true);
    setRejectError(null);
    try {
      await pyservices.post(`/onboarding/answer-sets/${answerSet.id}/reject`, {
        lockVersion: answerSet.lockVersion,
        reviewNote: reviewNote.trim(),
      });
      toast.success("Answers rejected.");
      setRejectOpen(false);
      setReviewNote("");
      await refresh();
    } catch (err) {
      setRejectError(errorText(err));
    } finally {
      setRejecting(false);
    }
  };

  const comparison = answerSet?.comparison ?? null;
  const inReview = answerSet?.status === "needs_review";
  // §11.4 corrections (ReviewCorrections) while the set waits for review.
  const correcting = inReview && can("answers.review");
  const ackAccounts = (answerSet?.bankAccounts ?? []).filter(
    (account) => needsAck(account) || ackRequiredIds.includes(account.id),
  );

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">
            {answerSet ? (
              <>
                Answers from {answerSet.airport.icaoCode}
                <span className="mx-2 text-slate-300">·</span>
                {answerSet.airport.name}
              </>
            ) : (
              "Answers"
            )}
          </h1>
          {answerSet && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <StatusTag list={ANSWER_SET_STATUSES} value={answerSet.status} />
              {answerSet.versionNumber !== null && <span>Version {answerSet.versionNumber}</span>}
              <span>
                {labelOf(CHANNELS, answerSet.channel).label}, {formatDateTime(answerSet.submittedAt)}
              </span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {answerSet && inReview && (
            <Button type="primary" href={`#${ANSWER_SET_SECTIONS.review}`}>
              Go to review
            </Button>
          )}
          {/* B88: opened from the Replies list (?from=replies, kept by the section links) */}
          {new URLSearchParams(location.search).get("from") === "replies" ? (
            <BackButton to="/onboarding/replies" label="all replies" inline />
          ) : (
            <BackButton to="/onboarding/review" label="the review queue" inline />
          )}
        </div>
      </div>

      {error && <Alert type="error" showIcon message={error} className="!mb-4" />}
      <Spin spinning={Boolean(id) && isPending}>
        {answerSet && (
          <div className="grid min-w-0 grid-cols-1 gap-4 [&>*]:min-w-0">
            <Card title="Summary">
              {/* Left and right rows in pairs (Airport beside Submitted, …), so a two-line value keeps both
                  columns lined up. */}
              <div className="grid grid-cols-1 gap-x-10 lg:grid-cols-2 lg:[&>*:nth-last-child(2)]:border-b-0">
                <InfoRow label="Airport">
                  <Link to={`/onboarding/airports/${answerSet.airport.id}`}>
                    {answerSet.airport.icaoCode} · {answerSet.airport.name}
                  </Link>
                </InfoRow>
                <InfoRow label="Submitted">{formatDateTime(answerSet.submittedAt)}</InfoRow>
                <InfoRow label="Received by">{labelOf(CHANNELS, answerSet.channel).label}</InfoRow>
                <InfoRow label="Reviewed">
                  {answerSet.reviewedAt ? (
                    <>
                      {formatDateTime(answerSet.reviewedAt)}
                      {answerSet.reviewedBy?.name && (
                        <span className="font-normal text-slate-500"> by {answerSet.reviewedBy.name}</span>
                      )}
                    </>
                  ) : (
                    <span className="font-normal text-slate-400">Not yet</span>
                  )}
                </InfoRow>
                <InfoRow label="From">
                  {answerSet.submittedByEmail && answerSet.flags.submittedByUnknown ? (
                    // B102: e.g. a colleague the email was forwarded to with the mail app's own Forward.
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {answerSet.submittedByEmail}
                      <Tooltip title="We did not write to this address: it is not one of the airport's contacts. The email may have been forwarded with the mail app instead of our button. Check the sender before confirming.">
                        <span className="rounded bg-orange-50 px-1.5 py-0.5 text-xs font-medium text-orange-700">Not a contact</span>
                      </Tooltip>
                      {can("airports.edit") && (
                        <Button size="small" disabled={!meta} onClick={() => setAddingContact(true)}>
                          Add as contact
                        </Button>
                      )}
                    </span>
                  ) : answerSet.submittedByEmail ?? (
                    // The form's email field is optional; an admin's edit has no sender.
                    <Tooltip title={answerSet.channel === "admin_edit" ? undefined : "Follow-ups go to the airport's recipients."}>
                      <span className="font-normal text-slate-400">
                        {answerSet.channel === "admin_edit"
                          ? "No sender (entered by an admin)"
                          : answerSet.channel === "email_reply"
                            ? "Not known"
                            : "Not given on the form"}
                      </span>
                    </Tooltip>
                  )}
                </InfoRow>
                <InfoRow label="Compared with">
                  {comparison?.againstAnswerSetId ? (
                    <>
                      {/* A link only to another set: when the set in use is this one, it is plain text. */}
                      {comparison.againstAnswerSetId === answerSet.id ? (
                        <span>
                          {labelOf(CHANNELS, answerSet.channel).label}, {formatDateTime(answerSet.submittedAt)}
                        </span>
                      ) : (
                        <Link to={`/onboarding/answer-sets/${comparison.againstAnswerSetId}`}>
                          {against
                            ? `${labelOf(CHANNELS, against.channel).label}, ${formatDateTime(against.submittedAt)}`
                            : "The earlier answers"}
                        </Link>
                      )}
                      <div className="text-xs font-normal text-slate-500">
                        {comparison.againstAnswerSetId === answerSet.id
                          ? `${answerSet.versionNumber ? `Version ${answerSet.versionNumber}, ` : ""}${AGAINST_TEXT[comparison.against]} (this one)`
                          : `${against?.versionNumber ? `Version ${against.versionNumber}, ` : ""}${AGAINST_TEXT[comparison.against]}`}
                      </div>
                    </>
                  ) : (
                    <span className="font-normal text-slate-400">Nothing confirmed yet</span>
                  )}
                </InfoRow>
                <InfoRow label="Read by">{labelOf(PARSE_METHODS, answerSet.parseMethod).label}</InfoRow>
                <InfoRow label="Needs attention">
                  <FlagTags
                    flags={answerSet.flags}
                    none="Nothing flagged"
                    links={answerSetFlagLinks(answerSet.id, can("ai_spend.view"))}
                  />
                </InfoRow>
              </div>
              {answerSet.reviewNote && (
                <Alert className="!mt-3" type="info" showIcon message="Review note" description={answerSet.reviewNote} />
              )}
              {comparison && comparison.refreshOnConfirm.length > 0 && (
                <Alert
                  className="!mt-3"
                  type="info"
                  showIcon
                  message="Not answered in this reply"
                  description={`On confirm, these keep the current confirmed answers: ${comparison.refreshOnConfirm
                    .map((key) => answerLabel(meta, key).label)
                    .join(", ")}.`}
                />
              )}
            </Card>

            <AnswerSetSections
              answerSet={answerSet}
              meta={meta}
              correcting={correcting}
              canReveal={can("bank.reveal")}
              onSaved={refresh}
            />

            <FollowupsCard answerSet={answerSet} meta={meta} canReview={can("answers.review")} />

            {inReview && (
              <Card id={ANSWER_SET_SECTIONS.review} title="Review" className="scroll-mt-4">
                <Space direction="vertical" className="w-full" size="middle">
                  {ackAccounts.map((account) => (
                    <label key={account.id} className="block text-sm">
                      The account holder name of {purposeLabel(meta, account)} does not match the bank's record. Why accept it?
                      <Input
                        className="mt-1"
                        maxLength={500}
                        status={ackRequiredIds.includes(account.id) && !ackReasons[account.id]?.trim() ? "error" : undefined}
                        value={ackReasons[account.id] ?? ""}
                        onChange={(event) => setAckReasons({ ...ackReasons, [account.id]: event.target.value })}
                      />
                    </label>
                  ))}
                  {answerSet.flags.dataChangedSinceArrival && (
                    <Checkbox
                      checked={acknowledgeDataChanged}
                      onChange={(event) => setAcknowledgeDataChanged(event.target.checked)}
                    >
                      The airport's confirmed answers changed after this reply arrived. Confirm anyway.
                    </Checkbox>
                  )}
                  <label className="block text-sm">
                    Note (optional)
                    <Input.TextArea
                      className="mt-1"
                      rows={2}
                      maxLength={2000}
                      value={confirmReason}
                      onChange={(event) => setConfirmReason(event.target.value)}
                    />
                  </label>
                  {confirmError && <Alert type="error" showIcon message={confirmError} />}
                  <Space>
                    <Button type="primary" loading={confirming} onClick={confirm}>
                      Confirm answers
                    </Button>
                    <Button danger onClick={() => setRejectOpen(true)}>
                      Reject
                    </Button>
                  </Space>
                </Space>
              </Card>
            )}
          </div>
        )}
      </Spin>

      <Modal
        open={rejectOpen}
        title="Reject these answers"
        okText="Reject"
        okButtonProps={{ danger: true, disabled: !reviewNote.trim() }}
        confirmLoading={rejecting}
        onOk={reject}
        onCancel={() => setRejectOpen(false)}
      >
        <label className="block text-sm">
          Why are they rejected?
          <Input.TextArea
            className="mt-1"
            rows={3}
            maxLength={2000}
            value={reviewNote}
            onChange={(event) => setReviewNote(event.target.value)}
          />
        </label>
        {rejectError && <Alert className="!mt-2" type="error" showIcon message={rejectError} />}
      </Modal>
      {addingContact && meta && answerSet?.submittedByEmail && (
        <RecipientFormModal
          target={{ airportId: answerSet.airport.id }}
          initialEmail={answerSet.submittedByEmail}
          designations={meta.designations}
          mailRoles={meta.mailRoles}
          canSetMailRole={can("airport_mailing.edit")}
          onCreated={() => toast.success("Contact added.")}
          onUpdated={() => undefined}
          onDone={refresh}
          onClose={() => setAddingContact(false)}
        />
      )}
    </div>
  );
};

export default AnswerSetDetail;
