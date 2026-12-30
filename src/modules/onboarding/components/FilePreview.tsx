import { useEffect, useState } from "react";
import { Alert, Button, Modal, Spin, Tooltip } from "antd";
import toast from "react-hot-toast";
import { Download, Eye, FileText, Image as ImageIcon } from "lucide-react";
import { errorText, formatDate } from "../format";
import { SCAN_STATUSES, labelOf } from "../labels";
import { tagTone } from "../tones";
import { getRaw, saveBlob } from "../raw";
import type { Attachment } from "../types";
import { Chip } from "./CardBits";

/**
 * An attachment's name that opens it (PRD API §13.2): PDF, PNG and JPEG in a preview popup (`inline=true`, shown from
 * memory, freed on close), other types straight to a download; a download button beside it. Every open is recorded on
 * the server. A file that is deleted, infected, or a bank question's file without `bank.reveal` is shown by name only.
 */

/** The types the server shows inline (§13.2); others can only be downloaded. */
const PREVIEWABLE = ["application/pdf", "image/png", "image/jpeg"];

const fileUrl = (id: string) => `/onboarding/attachments/${id}/download`;

/** Why a file can't be opened, or null. `allowed`: false for a bank question's file without `bank.reveal`. */
const blockedReason = (file: Attachment, allowed: boolean): string | null => {
  if (file.contentDeleted) return "File deleted";
  if (file.scanStatus === "infected") return "Infected";
  if (!allowed) return "Needs bank access";
  return null;
};

const download = async (file: Attachment) => {
  try {
    const { data } = await getRaw<Blob>(fileUrl(file.id), "blob");
    saveBlob(data, file.originalFilename);
  } catch (err) {
    toast.error(errorText(err));
  }
};

const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** The popup: the image, or the PDF in the browser's viewer, with Download; a note when the file is not known clean. */
const PreviewModal = ({ file, onClose }: { file: Attachment; onClose: () => void }) => {
  const [preview, setPreview] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const contentType = file.contentType;

  useEffect(() => {
    let live = true;
    let url: string | null = null;
    getRaw<Blob>(fileUrl(file.id), "blob", { inline: "true" })
      .then(({ data }) => {
        if (!live) return;
        // The stored type, so the browser shows a PDF in its viewer whatever the response said.
        const blob = new Blob([data], { type: contentType });
        url = URL.createObjectURL(blob);
        setPreview({ blob, url });
      })
      .catch((err) => {
        if (live) setError(errorText(err));
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.id, contentType]);

  const scanNote =
    file.scanStatus === "not_scanned"
      ? "This file has not been scanned for viruses yet."
      : file.scanStatus === "error"
        ? "The virus scan of this file failed."
        : null;

  return (
    <Modal
      open
      onCancel={onClose}
      width={960}
      centered
      title={
        <span className="flex min-w-0 items-baseline gap-2 pr-6">
          <span className="truncate">{file.originalFilename}</span>
          <span className="shrink-0 text-xs font-normal text-slate-400">{sizeText(file.sizeBytes)}</span>
        </span>
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button onClick={onClose}>Close</Button>
          <Button
            type="primary"
            icon={<Download className="h-4 w-4" aria-hidden="true" />}
            onClick={() => (preview ? saveBlob(preview.blob, file.originalFilename) : download(file))}
          >
            Download
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {scanNote && <Alert type="warning" showIcon message={scanNote} />}
        {error ? (
          <Alert type="error" showIcon message={error} />
        ) : !preview ? (
          <div className="flex h-[60vh] items-center justify-center">
            <Spin />
          </div>
        ) : file.contentType === "application/pdf" ? (
          <iframe src={preview.url} title={file.originalFilename} className="h-[70vh] w-full rounded-lg ring-1 ring-slate-200" />
        ) : (
          <div className="flex justify-center rounded-lg bg-slate-50 p-2 ring-1 ring-slate-200">
            <img src={preview.url} alt={file.originalFilename} className="max-h-[70vh] max-w-full object-contain" />
          </div>
        )}
      </div>
    </Modal>
  );
};

/**
 * The file's name as a link that opens it, and a download button after it; a blocked file's name as plain text.
 * `allowed`: false for a bank question's file without `bank.reveal`.
 */
export const FileOpen = ({ file, allowed, className = "" }: { file: Attachment; allowed: boolean; className?: string }) => {
  const [open, setOpen] = useState(false);
  if (blockedReason(file, allowed)) {
    return (
      <span className={`min-w-0 truncate text-slate-700 ${className}`} title={file.originalFilename}>
        {file.originalFilename}
      </span>
    );
  }
  const previewable = PREVIEWABLE.includes(file.contentType);
  return (
    <>
      <button
        type="button"
        onClick={() => (previewable ? setOpen(true) : download(file))}
        title={previewable ? `Open ${file.originalFilename}` : `Download ${file.originalFilename}`}
        className={`min-w-0 truncate text-left !text-brand-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 ${className}`}
      >
        {file.originalFilename}
      </button>
      <Tooltip title="Download" mouseEnterDelay={0.4}>
        <button
          type="button"
          onClick={() => download(file)}
          aria-label={`Download ${file.originalFilename}`}
          className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </Tooltip>
      {open && <PreviewModal file={file} onClose={() => setOpen(false)} />}
    </>
  );
};

/** "Word", "Excel", "PNG", "PDF", "JPEG": the file's kind for the tile, from its stored type. */
const kindOf = (file: Attachment) => {
  if (/word/.test(file.contentType)) return "Word";
  if (/excel|spreadsheet/.test(file.contentType)) return "Excel";
  return (file.contentType.split("/")[1] ?? "File").toUpperCase();
};

/**
 * A file as a tile: a coloured icon for its kind, the name with its kind, size and scan status under it, and Preview
 * and Download on the right (a click anywhere on a previewable tile opens it too). A blocked file says why instead.
 * `allowed`: false for a bank question's file without `bank.reveal`. `wide`: the full width (otherwise at most 36rem).
 */
export const FileTile = ({
  file,
  allowed,
  wide = false,
  note,
}: {
  file: Attachment;
  allowed: boolean;
  wide?: boolean;
  /** After the kind and size, e.g. the question the file belongs to. */
  note?: string;
}) => {
  const [open, setOpen] = useState(false);
  const blocked = blockedReason(file, allowed);
  const previewable = !blocked && PREVIEWABLE.includes(file.contentType);
  const pdf = file.contentType === "application/pdf";
  const Icon = file.contentType.startsWith("image/") ? ImageIcon : FileText;
  const scan = labelOf(SCAN_STATUSES, file.scanStatus);
  return (
    <div
      onClick={previewable ? () => setOpen(true) : undefined}
      className={`flex w-full ${wide ? "" : "max-w-xl"} items-center gap-3 rounded-lg bg-white px-3 py-2.5 ring-1 ring-slate-200 transition-shadow ${
        previewable ? "cursor-pointer hover:shadow-sm hover:ring-brand-200" : ""
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${pdf ? "bg-red-50 text-red-600" : "bg-brand-50 text-brand-600"}`}
        aria-hidden="true"
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-slate-800" title={file.originalFilename}>
          {file.originalFilename}
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
          <span className="min-w-0 truncate" title={note}>
            {kindOf(file)} · {sizeText(file.sizeBytes)}
            {note ? ` · ${note}` : ""}
          </span>
          {file.scanStatus !== "clean" && (
            <span className="shrink-0">
              <Chip tone={tagTone(scan.color)}>{scan.label}</Chip>
            </span>
          )}
        </div>
        {file.kept && <div className="mt-0.5 text-xs text-slate-500">From an earlier version, {formatDate(file.createdAt)}</div>}
      </div>
      {blocked ? (
        <Chip tone="slate">{blocked}</Chip>
      ) : (
        <span className="flex shrink-0 items-center gap-1" onClick={(event) => event.stopPropagation()}>
          {previewable && (
            <Button size="small" icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />} onClick={() => setOpen(true)}>
              Preview
            </Button>
          )}
          <Tooltip title="Download" mouseEnterDelay={0.4}>
            <Button
              size="small"
              type="text"
              aria-label={`Download ${file.originalFilename}`}
              icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => download(file)}
            />
          </Tooltip>
        </span>
      )}
      {open && (
        <span onClick={(event) => event.stopPropagation()}>
          <PreviewModal file={file} onClose={() => setOpen(false)} />
        </span>
      )}
    </div>
  );
};
