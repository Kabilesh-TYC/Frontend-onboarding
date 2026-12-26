import { useContext, useState } from "react";
import { useLocation } from "react-router-dom";
import { Alert, Button, Card, Input, Modal, Radio, Select, Space, Tag } from "antd";
import toast from "react-hot-toast";
import { AccessContext, useCan } from "../access";
import { useAirportSearch } from "../airportSearch";
import BackButton from "../components/BackButton";
import ExportButton from "../components/ExportButton";
import { errorText } from "../format";
import { answerStatusLabel, labelOf, MAILING_STATES } from "../labels";
import { dispositionFilename, postBlob, saveBlob } from "../raw";
import type { Option } from "../types";
import ToggleSwitch from "../components/ToggleSwitch";

const MAX_BANK_AIRPORTS = 500; // §20.2, B42
const BANK_REASON_MAX = 255;

type BankScope = "all" | "chosen";

/** The Airports page's filters (§7.1) in words, e.g. 'search "chennai" · answers: Up to date'. */
const filterText = (filters: Record<string, string>): string =>
  [
    filters.q ? `search "${filters.q}"` : "",
    filters.answerStatus
      ? `answers: ${filters.answerStatus.split(",").map((value) => answerStatusLabel(value).label).join(", ")}`
      : "",
    filters.mailingState
      ? `automatic emails: ${filters.mailingState.split(",").map((value) => labelOf(MAILING_STATES, value).label).join(", ")}`
      : "",
    filters.deleted === "only" ? "deleted airports only" : "",
  ]
    .filter(Boolean)
    .join(" · ");

/**
 * PRD API §20 (B49): §20.1 answers and recipients (`data.export`; `deleted=include` only with `records.delete`) and
 * §20.2 the full bank export (role "superadmin"). The bank file's password (header X-Export-Password) lives only in
 * the state of its modal and is cleared when the modal closes; it is never logged, stored or put in a URL. Reached
 * from the Airports page's Export button (B86), so it has no menu tab of its own; it also holds the airports files
 * (§20.1 `airports`: the master list as Excel, B87, or the list's columns as CSV), with the filters brought from there.
 */
const Exports = () => {
  const can = useCan();
  const { isSuperadmin } = useContext(AccessContext);
  const canExport = can("data.export");
  // B86: the Airports page's Export brings its filters; the airports files use them until cleared.
  const brought = (useLocation().state as { airportFilters?: Record<string, string> } | null)?.airportFilters ?? {};
  const [airportFilters, setAirportFilters] = useState<Record<string, string>>(brought);
  const airportsFiltered = Object.keys(airportFilters).length > 0;
  const [includeDeleted, setIncludeDeleted] = useState(false);

  const [scope, setScope] = useState<BankScope>("all");
  const [chosen, setChosen] = useState<Option[]>([]);
  const [reason, setReason] = useState("");
  const [bankBusy, setBankBusy] = useState(false);
  const [bankError, setBankError] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const airportSearch = useAirportSearch();

  const bankReady = !!reason.trim() && (scope === "all" || chosen.length > 0);

  const exportBank = async () => {
    setBankBusy(true);
    setBankError(null);
    try {
      const airportIds = scope === "all" ? null : chosen.map((option) => option.value);
      const response = await postBlob("/onboarding/exports/bank", { airportIds, reason: reason.trim() });
      saveBlob(response.data, dispositionFilename(response.headers["content-disposition"], "onboarding-bank.xlsx"));
      const header: unknown = response.headers["x-export-password"];
      if (typeof header === "string" && header) {
        setPassword(header);
      } else {
        setBankError("The file was saved, but its password did not arrive. Run the export again.");
      }
    } catch (err) {
      setBankError(errorText(err));
    } finally {
      setBankBusy(false);
    }
  };

  const copyPassword = async () => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      toast.success("Copied.");
    } catch {
      toast.error("Could not copy; select the password and copy it by hand.");
    }
  };

  // The chosen airports stay selectable (with their labels) after a new search.
  const chosenIds = new Set(chosen.map((option) => option.value));
  const shownAirports = [...chosen, ...airportSearch.options.filter((option) => !chosenIds.has(option.value))];

  const step = (number: number, title: string) => (
    <div className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-800">
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 text-xs text-white">{number}</span>
      {title}
    </div>
  );

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Exports</h1>
          <div className="text-xs text-slate-500">Download onboarding data as a spreadsheet. Every download is recorded in the history.</div>
        </div>
        <BackButton to="/onboarding/airports" label="airports" inline />
      </div>
      <div className="grid gap-4">
        {canExport && (
          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Airports" size="small" className="flex flex-col shadow-sm md:col-span-2" classNames={{ body: "flex flex-1 flex-col" }}>
              <p className="text-sm text-slate-600">
                Excel is the master list: the layout the import reads, so it can be edited and imported again. CSV has
                the Airports list's columns.
              </p>
              <p className="mt-2 text-sm text-slate-600">
                {airportsFiltered ? (
                  <>
                    Only the airports matching your filters: {filterText(airportFilters)}.{" "}
                    <Button type="link" size="small" className="!p-0" onClick={() => setAirportFilters({})}>
                      Export all airports instead
                    </Button>
                  </>
                ) : (
                  "All airports that are not deleted."
                )}
              </p>
              <div className="mt-auto pt-4">
                <ExportButton dataset="airports" buttons params={airportFilters} />
              </div>
            </Card>

            <Card title="Answers" size="small" className="flex flex-col shadow-sm" classNames={{ body: "flex flex-1 flex-col" }}>
              <p className="text-sm text-slate-600">
                The current answers of every airport, one row per airport. Bank account details are masked.
              </p>
              <div className="mt-auto pt-4">
                <ExportButton dataset="answers" buttons />
              </div>
            </Card>

            <Card title="Contacts" size="small" className="flex flex-col shadow-sm" classNames={{ body: "flex flex-1 flex-col" }}>
              <p className="text-sm text-slate-600">Everyone the airports' emails go to, sorted by ICAO code.</p>
              {can("records.delete") && (
                <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                  <ToggleSwitch size="small" checked={includeDeleted} onChange={setIncludeDeleted} /> Also include deleted contacts
                </label>
              )}
              <div className="mt-auto pt-4">
                <ExportButton dataset="recipients" buttons params={{ deleted: includeDeleted ? "include" : "exclude" }} />
              </div>
            </Card>
          </div>
        )}

        {isSuperadmin && (
          <Card
            title="Full bank details"
            size="small"
            className="border-red-200 shadow-sm"
            extra={<Tag className="!m-0">Superadmin only</Tag>}
          >
            <Alert
              type="warning"
              showIcon
              className="!mb-4"
              message="This file holds full, unmasked bank details."
              description="It is locked with a password that is shown once, right after the download. Send the password separately from the file."
            />
            <div className="grid gap-5 md:grid-cols-2">
              <div className="min-w-0">
                {step(1, "Which airports")}
                <Radio.Group
                  optionType="button"
                  value={scope}
                  onChange={(event) => setScope(event.target.value as BankScope)}
                  options={[
                    { value: "all", label: "All airports with answers" },
                    { value: "chosen", label: "Only some airports" },
                  ]}
                />
                {scope === "chosen" && (
                  <div className="mt-3">
                    <Select
                      mode="multiple"
                      showSearch
                      className="!block w-full"
                      placeholder="Type an ICAO code or a name"
                      filterOption={false}
                      maxCount={MAX_BANK_AIRPORTS}
                      value={chosen.map((option) => option.value)}
                      options={shownAirports}
                      onSearch={airportSearch.search}
                      onChange={(values: string[]) =>
                        setChosen(
                          values
                            .map((value) => shownAirports.find((option) => option.value === value))
                            .filter((option): option is Option => !!option)
                        )
                      }
                      notFoundContent={null}
                    />
                    <div className="mt-1 text-xs text-slate-500">
                      {chosen.length} chosen, at most {MAX_BANK_AIRPORTS}
                    </div>
                  </div>
                )}
                {airportSearch.lookupError && <Alert type="error" showIcon message={airportSearch.lookupError} className="!mt-2" />}
              </div>
              <div className="min-w-0">
                {step(2, "Why you need it")}
                <Input.TextArea
                  rows={3}
                  maxLength={BANK_REASON_MAX}
                  showCount
                  placeholder="Kept in the history with the download"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>
            </div>
            {bankError && <Alert type="error" showIcon message={bankError} className="!mt-4" />}
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              <Button type="primary" danger loading={bankBusy} disabled={!bankReady} onClick={exportBank}>
                Download bank details
              </Button>
              {!bankReady && (
                <span className="text-xs text-slate-500">
                  {[
                    scope === "chosen" && chosen.length === 0 ? "Choose at least one airport." : null,
                    reason.trim() ? null : "Give a reason.",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </span>
              )}
            </div>
          </Card>
        )}
      </div>

      <Modal
        open={password !== null}
        title="Password for the bank file"
        onCancel={() => setPassword(null)}
        footer={<Button onClick={() => setPassword(null)}>Close</Button>}
        destroyOnHidden
      >
        <Space direction="vertical" className="w-full">
          <Space.Compact className="w-full">
            <Input readOnly value={password ?? ""} className="font-mono" />
            <Button onClick={copyPassword}>Copy</Button>
          </Space.Compact>
          <Alert
            type="info"
            showIcon
            message="This password is shown only now and is not stored anywhere. Send it separately from the file."
          />
        </Space>
      </Modal>
    </div>
  );
};

export default Exports;
