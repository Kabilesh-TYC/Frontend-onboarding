import { useState } from "react";
import { Button, Dropdown, Space } from "antd";
import toast from "react-hot-toast";
import { errorText } from "../format";
import { dispositionFilename, getRaw, saveBlob } from "../raw";

export type ExportDataset = "airports" | "recipients" | "answers" | "emails" | "history";

interface ExportButtonProps {
  dataset: ExportDataset;
  /** The filters the list sends now (no page, limit or sort); `format` is added here. */
  params?: Record<string, string>;
  label?: string;
  /** One button per format ("Download Excel", "Download CSV") instead of a menu. */
  buttons?: boolean;
}

const FORMATS = [
  { key: "xlsx", label: "Excel" },
  { key: "csv", label: "CSV" },
];

/** B87: the airports Excel file is the master list (the import's layout), not the list's columns. */
const XLSX_LABELS: Partial<Record<ExportDataset, string>> = { airports: "Excel (master list)" };

/**
 * PRD API §20.1 GET /exports/{dataset}?format=csv|xlsx (`data.export`; the parent shows the button only with it): a
 * CSV / XLSX menu that downloads the file. 422 (more than 50 000 rows) and 403 are shown as messages.
 */
const ExportButton = ({ dataset, params = {}, label = "Export", buttons = false }: ExportButtonProps) => {
  const [busy, setBusy] = useState<string | null>(null);
  const formats = FORMATS.map((format) =>
    format.key === "xlsx" ? { ...format, label: XLSX_LABELS[dataset] ?? format.label } : format,
  );

  const download = async (format: string) => {
    setBusy(format);
    try {
      const response = await getRaw<Blob>(`/onboarding/exports/${dataset}`, "blob", { ...params, format });
      saveBlob(response.data, dispositionFilename(response.headers["content-disposition"], `onboarding-${dataset}.${format}`));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  if (buttons) {
    return (
      <Space wrap>
        {formats.map((format, index) => (
          <Button
            key={format.key}
            type={index === 0 ? "primary" : "default"}
            loading={busy === format.key}
            disabled={busy !== null && busy !== format.key}
            onClick={() => download(format.key)}
          >
            Download {format.label}
          </Button>
        ))}
      </Space>
    );
  }

  return (
    <Dropdown trigger={["click"]} disabled={busy !== null} menu={{ items: formats, onClick: ({ key }) => download(key) }}>
      <Button loading={busy !== null}>{label}</Button>
    </Dropdown>
  );
};

export default ExportButton;
