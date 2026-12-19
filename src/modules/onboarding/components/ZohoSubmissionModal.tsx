import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Alert, Button, Descriptions, Modal, Select, Spin } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { useCan } from "../access";
import { useAirportSearch } from "../airportSearch";
import { errorBody, formatDateTime, isStale, loadErrorText } from "../format";
import { useRefreshAll } from "../queryClient";
import { ZOHO_ERRORS, ZOHO_STATUSES } from "../labels";
import { questionTitle, useMeta, valueLabel } from "../meta";
import { zohoSubmissionQuery } from "../queries/replies";
import type { ZohoSubmission } from "../types";
import ActionModal from "./ActionModal";
import StatusTag from "./StatusTag";

const ASSIGNABLE = ["unmatched", "failed"]; // §21a.4

const ASSIGN_ERRORS: Record<string, string> = {
  wrong_state: "This entry was matched in the meantime. Close this and refresh the list.",
  stale: "This entry changed in the meantime. Close this and open it again.",
  content_deleted: "This entry's answers were deleted after 180 days, so it can no longer be matched.",
};

/**
 * B88: a Zoho Forms delivery without answers to open (PRD API §21a.3 GET /zoho-submissions/{id}), from the Replies
 * list: when it came, the address typed on the form, why it was not matched and its files' questions; never a value.
 * **Match to an airport** (§21a.4, `replies.match`, with a reason) makes its answers for that airport.
 */
const ZohoSubmissionModal = ({ id, onClose, onMatched }: { id: string; onClose: () => void; onMatched: () => void }) => {
  const can = useCan();
  const { meta } = useMeta();
  const airportSearch = useAirportSearch();
  const refresh = useRefreshAll();
  const { data: item, error: loadError } = useQuery(zohoSubmissionQuery(id));
  const error = loadErrorText(loadError);
  const [matching, setMatching] = useState(false);
  const [airportId, setAirportId] = useState<string | null>(null);

  const canMatch = !!item && can("replies.match") && ASSIGNABLE.includes(item.status) && !item.payloadDeleted;

  const match = async (reason: string) => {
    if (!item || !airportId) return;
    let data: ZohoSubmission;
    try {
      ({ data } = await pyservices.post<ZohoSubmission>(`/onboarding/zoho-submissions/${item.id}/assign`, {
        airportId,
        reason,
        lockVersion: item.lockVersion,
      }));
    } catch (err) {
      // Changed meanwhile: load it again, so the entry shown (and opened again) is the current one.
      if (isStale(err) || errorBody(err)?.code === "wrong_state") refresh();
      throw err; // shown in the modal
    }
    toast.success(data.status === "answer_set_created" ? "Matched. Its answers are waiting for review." : "Matched.");
    onMatched();
  };

  // A file's question as on the answer set page: "Slot format", a bank question's as "Cheque · AAI & ANS charges".
  const fileLabel = (key: string | null): string => {
    if (!key) return "No question";
    const question = meta?.questions.find((entry) => entry.key === key);
    return question ? questionTitle(question).replace(/^Bank details for /, "Cheque · ") : valueLabel(key);
  };

  const why = item?.error ? (ZOHO_ERRORS[item.error] ?? `Its answers could not be saved (${item.error}).`) : null;

  return (
    <>
      <Modal
        open
        title="Zoho form entry"
        onCancel={onClose}
        width={560}
        footer={
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Close</Button>
            {canMatch && (
              <Button type="primary" onClick={() => setMatching(true)}>
                Match to an airport
              </Button>
            )}
          </div>
        }
      >
        {error && <Alert type="error" showIcon message={error} />}
        {!item && !error && <Spin className="!block py-8" />}
        {item && (
          <>
            {why && <Alert type={item.status === "failed" ? "error" : "warning"} showIcon className="!mb-4" message={why} />}
            {item.payloadDeleted && !item.answerSetId && (
              <Alert type="info" showIcon className="!mb-4" message="Its answers were deleted after 180 days." />
            )}
            <Descriptions
              column={1}
              size="small"
              items={[
                { key: "received", label: "Received", children: formatDateTime(item.receivedAt) },
                { key: "from", label: "Email typed on the form", children: item.submittedByEmail ?? "None" },
                {
                  key: "status",
                  label: "Status",
                  children: <StatusTag list={ZOHO_STATUSES} value={item.status} />,
                },
                ...(item.airport
                  ? [
                      {
                        key: "airport",
                        label: "Airport",
                        children: (
                          <Link to={`/onboarding/airports/${item.airport.id}`}>
                            {item.airport.icaoCode} · {item.airport.name}
                          </Link>
                        ),
                      },
                    ]
                  : []),
                {
                  key: "files",
                  label: "Files",
                  children: item.files.length
                    ? item.files.map((file) => (
                        <div key={file.fileId}>
                          {fileLabel(file.questionKey)}
                          {file.bankPosition ? `, account ${file.bankPosition}` : ""}
                        </div>
                      ))
                    : "None",
                },
                ...(item.unknownFields.length
                  ? [{ key: "unknown", label: "Fields we do not know", children: item.unknownFields.join(", ") }]
                  : []),
              ]}
            />
          </>
        )}
      </Modal>

      {matching && item && (
        <ActionModal
          title="Match the entry to an airport"
          okText="Match"
          okDisabled={!airportId}
          errorMessages={ASSIGN_ERRORS}
          onSubmit={match}
          onClose={() => setMatching(false)}
        >
          <Alert
            type="info"
            showIcon
            className="!mb-3"
            message="Its answers are saved for this airport and wait for review."
          />
          <label className="mb-3 block text-sm">
            Airport
            <Select
              showSearch
              allowClear
              className="!mt-1 !block w-full"
              placeholder="Type an ICAO code or a name"
              filterOption={false}
              value={airportId ?? undefined}
              options={airportSearch.options}
              onSearch={airportSearch.search}
              onChange={(value: string | undefined) => setAirportId(value ?? null)}
              notFoundContent={null}
            />
          </label>
          {airportSearch.lookupError && <Alert type="error" showIcon message={airportSearch.lookupError} className="!mb-3" />}
        </ActionModal>
      )}
    </>
  );
};

export default ZohoSubmissionModal;
