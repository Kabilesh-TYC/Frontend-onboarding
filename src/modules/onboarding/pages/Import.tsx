import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Button, Spin, Table, Upload } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import BackButton from "../components/BackButton";
import StatusTag from "../components/StatusTag";
import { errorText, formatDateTime } from "../format";
import { IMPORT_STATUSES, labelOf } from "../labels";
import type { Import, Page } from "../types";

const PAGE_SIZE = 50;
const MAX_BYTES = 5 * 1024 * 1024; // §19.1: 5 MiB (413 above)

/** An import in one of these states blocks a new upload (409 import_in_progress, §19.1). */
const OPEN_STATUSES: Import["status"][] = ["uploaded", "preview_ready", "applying"];

const STEPS = [
  { title: "Upload the file", text: "The airport master list as an Excel file, at most 5 MB." },
  { title: "Check the preview", text: "See which airports would be added, updated or skipped. Nothing is saved yet." },
  { title: "Apply or cancel", text: "Apply saves the changes and keeps them in the history. Cancel leaves the airports as they are." },
];

/** "12 added · 3 updated · 40 unchanged", plus skipped and conflicts when there are any. */
const changesText = (row: Import): { main: string; extra: string[] } => ({
  main: [`${row.counts.added} added`, `${row.counts.updated} updated`, `${row.counts.unchanged} unchanged`].join(" · "),
  extra: [
    row.counts.skipped ? `${row.counts.skipped} skipped` : "",
    row.counts.conflicts ? `${row.counts.conflicts} conflict${row.counts.conflicts === 1 ? "" : "s"}` : "",
  ].filter(Boolean),
});

/**
 * PRD API §19: upload an Excel file (POST /imports) and the list of imports (GET /imports, newest first). Reached from
 * the Airports page's Import button (B85), so it has no menu tab of its own.
 */
const ImportPage = () => {
  const navigate = useNavigate();
  const [result, setResult] = useState<Page<Import> | null>(null);
  const [newest, setNewest] = useState<Import | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listResponse, newestResponse] = await Promise.all([
        pyservices.get<Page<Import>>("/onboarding/imports", { params: { page, limit: PAGE_SIZE } }),
        pyservices.get<Page<Import>>("/onboarding/imports", { params: { page: 1, limit: 1 } }),
      ]);
      setResult(listResponse.data);
      setNewest(newestResponse.data.items[0] ?? null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  const upload = async (file: File) => {
    setUploadError(null);
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setUploadError("Only Excel files can be imported.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setUploadError("The file is larger than 5 MB.");
      return;
    }
    const form = new FormData();
    form.append("file", file); // the browser sets the multipart Content-Type with its boundary
    setUploading(true);
    try {
      const { data } = await pyservices.post<Import>("/onboarding/imports", form);
      // §19.1: a file that cannot be parsed still answers 201, with status "failed" (its page shows `error`).
      if (data.status === "failed") toast.error("The file was stored but could not be read.");
      else toast.success("Preview ready.");
      navigate(`/onboarding/import/${data.id}`);
    } catch (err) {
      setUploadError(errorText(err));
    } finally {
      setUploading(false);
    }
  };

  const openImport = newest && OPEN_STATUSES.includes(newest.status) ? newest : null;
  const total = result?.total;

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Import airports from Excel</h1>
          <div className="text-xs text-slate-500">
            Upload the airport master list. You see what would change before anything is saved.
          </div>
        </div>
        <BackButton to="/onboarding/airports" label="airports" inline />
      </div>
      {error && <Alert type="error" showIcon message={error} className="!mb-4" />}

      <div className="mb-4 grid gap-3 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <div key={step.title} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-medium text-white">
              {index + 1}
            </span>
            <div>
              <div className="text-sm font-medium text-slate-800">{step.title}</div>
              <div className="text-xs text-slate-500">{step.text}</div>
            </div>
          </div>
        ))}
      </div>

      {openImport ? (
        <Alert
          type="info"
          showIcon
          className="!mb-6"
          message={`An import is open: ${openImport.file.originalFilename} (${labelOf(IMPORT_STATUSES, openImport.status).label.toLowerCase()}).`}
          description="Apply or cancel it before uploading another file."
          action={
            <Button type="primary" onClick={() => navigate(`/onboarding/import/${openImport.id}`)}>
              Open it
            </Button>
          }
        />
      ) : (
        <div className="mb-6">
          <Spin spinning={uploading}>
            <Upload.Dragger
              accept=".xlsx"
              multiple={false}
              showUploadList={false}
              disabled={uploading}
              beforeUpload={(file) => {
                upload(file);
                return false;
              }}
            >
              <p className="text-base font-medium">Click or drop the Excel file here</p>
              <p className="text-sm text-slate-500">The airport master list, at most 5 MB. A preview is built first.</p>
            </Upload.Dragger>
          </Spin>
          {uploadError && <Alert type="error" showIcon message={uploadError} className="!mt-2" />}
        </div>
      )}

      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-800">Earlier imports</h2>
        {!!total && <span className="text-xs text-slate-500">{total}, newest first</span>}
      </div>
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <Table<Import>
          rowKey="id"
          loading={loading}
          dataSource={result?.items ?? []}
          scroll={{ x: true }}
          rowClassName="cursor-pointer"
          onRow={(row) => ({ onClick: () => navigate(`/onboarding/import/${row.id}`) })}
          locale={{ emptyText: "No imports yet." }}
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
              title: "File",
              key: "file",
              render: (_, row) => (
                <div className="max-w-xs">
                  <div className="truncate font-medium text-slate-800">{row.file.originalFilename}</div>
                  <div className="text-xs text-slate-500">
                    {formatDateTime(row.uploadedAt)}
                    {row.uploadedBy?.name ? ` by ${row.uploadedBy.name}` : ""}
                  </div>
                </div>
              ),
            },
            {
              title: "Status",
              dataIndex: "status",
              render: (value: string, row) => (
                <div>
                  <StatusTag list={IMPORT_STATUSES} value={value} />
                  {row.appliedAt && <div className="mt-1 text-xs text-slate-500">{formatDateTime(row.appliedAt)}</div>}
                </div>
              ),
            },
            {
              title: "Airports",
              key: "counts",
              render: (_, row) => {
                if (row.status === "failed") return <span className="text-slate-400">—</span>;
                const { main, extra } = changesText(row);
                return (
                  <div>
                    <div>
                      {row.counts.total} rows: {main}
                    </div>
                    {extra.length > 0 && <div className="text-xs text-orange-600">{extra.join(" · ")}</div>}
                  </div>
                );
              },
            },
            {
              title: "",
              key: "open",
              align: "right",
              render: (_, row) => (
                <Button
                  size="small"
                  type={row.status === "preview_ready" ? "primary" : "default"}
                  onClick={(event) => {
                    event.stopPropagation();
                    navigate(`/onboarding/import/${row.id}`);
                  }}
                >
                  {row.status === "preview_ready" ? "Check preview" : "Open"}
                </Button>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
};

export default ImportPage;
