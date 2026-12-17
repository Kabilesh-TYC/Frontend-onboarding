import { useState, type ReactNode } from "react";
import { Alert, Input, Modal, Space } from "antd";
import { errorBody, errorText } from "../format";

interface ActionModalProps {
  title: string;
  okText?: string;
  danger?: boolean;
  /**
   * "required" (default): a reason text area, trimmed, OK disabled while empty; "optional": the same text area, may stay
   * empty (onSubmit gets ""); "none": no reason.
   */
  reason?: "required" | "optional" | "none";
  reasonMax?: number;
  okDisabled?: boolean;
  /** The popup's width in px (antd's default, 520, when left out); it still fits narrow windows. */
  width?: number;
  /** Plain messages by error `code` (e.g. the 409 codes of the action); other errors show errorText. */
  errorMessages?: Record<string, string>;
  children?: ReactNode;
  /** Runs the action with the trimmed reason; an error is shown in the modal and the modal stays open. */
  onSubmit: (reason: string) => Promise<void>;
  onClose: () => void;
}

/**
 * The reason modal of the module's actions (as in AirportDetail and Access). Mount it only while it is open
 * (`{pending && <ActionModal … />}`), so each opening starts with an empty reason and no error.
 */
const ActionModal = ({
  title,
  okText = "Save",
  danger = false,
  reason = "required",
  reasonMax = 2000,
  okDisabled = false,
  width,
  errorMessages,
  children,
  onSubmit,
  onClose,
}: ActionModalProps) => {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSubmit(text.trim());
      onClose();
    } catch (err) {
      const code = errorBody(err)?.code;
      setError((code && errorMessages?.[code]) || errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={title}
      okText={okText}
      width={width}
      okButtonProps={{ disabled: okDisabled || (reason === "required" && !text.trim()), danger }}
      confirmLoading={saving}
      onOk={submit}
      onCancel={onClose}
      destroyOnHidden
    >
      <Space direction="vertical" className="w-full">
        {children}
        {reason !== "none" && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">{reason === "optional" ? "Reason (optional)" : "Reason"}</span>
            {/* No resize handle: the box grows with the text instead (3 to 6 lines). */}
            <Input.TextArea
              autoSize={{ minRows: 3, maxRows: 6 }}
              style={{ resize: "none" }}
              maxLength={reasonMax}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
        )}
        {error && <Alert type="error" showIcon message={error} />}
      </Space>
    </Modal>
  );
};

export default ActionModal;
