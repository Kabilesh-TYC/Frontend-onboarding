import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Button, ConfigProvider, DatePicker, Select, Table } from "antd";
import type { Dayjs } from "dayjs";
import pyservices from "../../../pyservices/client";
import { useCan } from "../access";
import { airportLabel, useAirportSearch } from "../airportSearch";
import ExportButton from "../components/ExportButton";
import PillNav from "../components/PillNav";
import EmailStatusTag from "../components/EmailStatusTag";
import { useFillHeight } from "../fillHeight";
import { errorText, formatDateTime } from "../format";
import { EMAIL_KINDS, labelOf } from "../labels";
import { useMeta } from "../meta";
import { LIFT, TABLE_HEAD, TABLE_THEME } from "../surface";
import type { Airport, EmailListItem, Option, Page } from "../types";
import ToggleSwitch from "../components/ToggleSwitch";

const PAGE_SIZE = 50;

type Sort = "-createdAt" | "-sentAt";

const SORTS: { value: Sort; label: string }[] = [
  { value: "-createdAt", label: "Newest first" },
  { value: "-sentAt", label: "Last sent first" },
];

const TRIGGERS: Option[] = [
  { value: "system", label: "Automatic" },
  { value: "admin", label: "An admin" },
];

type View = "all" | "waiting" | "sent" | "problems" | "discarded";

/** The tabs and the §10.1 statuses each asks for ("All" sends none). */
const VIEWS: { value: View; label: string; statuses: string[] }[] = [
  { value: "all", label: "All", statuses: [] },
  { value: "waiting", label: "Waiting to send", statuses: ["awaiting_approval", "queued", "sending"] },
  { value: "sent", label: "Sent", statuses: ["sent"] },
  { value: "problems", label: "Not delivered", statuses: ["failed", "unknown"] },
  { value: "discarded", label: "Discarded", statuses: ["discarded"] },
];

/** A RangePicker end as "YYYY-MM-DD", or null when open or cleared. */
const day = (value: Dayjs | null | undefined): string | null => (value ? value.format("YYYY-MM-DD") : null);

const triggeredText = (row: EmailListItem): string =>
  row.triggeredBy.type === "system" ? "Automatic" : (row.triggeredBy.user?.name ?? "An admin");

/** "Request 1", "Reminder 2", "Bank notice". */
const kindText = (row: EmailListItem): string =>
  `${labelOf(EMAIL_KINDS, row.kind).label}${row.sequenceInCycle && row.kind !== "bank_validation_notice" ? ` ${row.sequenceInCycle}` : ""}`;

/**
 * PRD API §10.1 GET /emails (`view`, B49) with filters status, kind, triggered by, bounces, sent date range (days in the
 * mailing timezone) and airport; `?airportId=` in the URL presets the airport (the link of the airport page). Export
 * (§20.1, `data.export`) sends the same filters.
 */
const Emails = () => {
  const can = useCan();
  const navigate = useNavigate();
  const { metaError } = useMeta();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlAirportId = searchParams.get("airportId");
  const [result, setResult] = useState<Page<EmailListItem> | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [view, setView] = useState<View>("all");
  const [kinds, setKinds] = useState<string[]>([]);
  const [triggeredBy, setTriggeredBy] = useState<string | null>(null);
  const [hasBounces, setHasBounces] = useState(false);
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [sort, setSort] = useState<Sort>("-createdAt");
  const [airport, setAirport] = useState<Option | null>(urlAirportId ? { value: urlAirportId, label: urlAirportId } : null);
  const airportSearch = useAirportSearch();

  // `?airportId=` (also when a link or the menu changes it while the page is open): the filter, labelled from
  // GET /airports/{id}. The airport select writes the URL, so the two never differ.
  useEffect(() => {
    setPage(1);
    if (!urlAirportId) {
      setAirport(null);
      return;
    }
    setAirport((current) => (current?.value === urlAirportId ? current : { value: urlAirportId, label: urlAirportId }));
    let live = true;
    pyservices
      .get<Airport>(`/onboarding/airports/${urlAirportId}`)
      .then(({ data }) =>
        live &&
        setAirport((current) => (current?.value === urlAirportId ? { value: urlAirportId, label: airportLabel(data) } : current))
      )
      .catch(() => undefined); // the list call shows the error (e.g. 404 for an unknown airport)
    return () => {
      live = false;
    };
  }, [urlAirportId]);

  const airportId = airport?.value ?? null;
  const status = (VIEWS.find((item) => item.value === view)?.statuses ?? []).join(",");
  const sentFrom = day(range?.[0]);
  const sentTo = day(range?.[1]);

  /** The §10.1 filters the list sends (and the export, §20.1). */
  const filters = useMemo(() => {
    const params: Record<string, string> = {};
    if (status) params.status = status;
    if (kinds.length) params.kind = kinds.join(",");
    if (triggeredBy) params.triggeredBy = triggeredBy;
    if (hasBounces) params.hasBounces = "true";
    if (sentFrom) params.sentFrom = sentFrom;
    if (sentTo) params.sentTo = sentTo;
    if (airportId) params.airportId = airportId;
    return params;
  }, [status, kinds, triggeredBy, hasBounces, sentFrom, sentTo, airportId]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    pyservices
      .get<Page<EmailListItem>>("/onboarding/emails", { params: { ...filters, sort, page, limit: PAGE_SIZE } })
      .then(({ data }) => live && setResult(data))
      .catch((err) => {
        if (!live) return;
        setResult(null);
        setError(errorText(err));
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [filters, sort, page]);

  // Every filter change starts again at page 1.
  const filter =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  /** The airport filter; the URL follows it, so a reload or a shared link keeps it. */
  const chooseAirport = (value: string | undefined) => {
    filter(setAirport)(shownAirports.find((option) => option.value === value) ?? null);
    setSearchParams(value ? { airportId: value } : {}, { replace: true });
  };

  // The chosen airport stays selectable (with its label) after a new search.
  const shownAirports = airport
    ? [airport, ...airportSearch.options.filter((option) => option.value !== airport.value)]
    : airportSearch.options;

  const filtered = kinds.length > 0 || triggeredBy !== null || hasBounces || range !== null || airport !== null;
  const clearFilters = () => {
    setKinds([]);
    setTriggeredBy(null);
    setHasBounces(false);
    setRange(null);
    setPage(1);
    if (airport) chooseAirport(undefined);
  };
  const total = result?.total;
  const { ref: tableCard, height: tableHeight } = useFillHeight();

  return (
    <div className="p-4 md:p-6">
      {/* Title, the views in the middle, the actions on the right. */}
      <div className="mb-5 mt-3 grid grid-cols-1 items-center gap-3 lg:grid-cols-[1fr_auto_1fr]">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-800">Emails</h1>
        <div className="lg:justify-self-center">
          <PillNav
            ariaLabel="Emails to show"
            value={view}
            options={VIEWS.map(({ value, label }) => ({ value, label }))}
            onChange={filter(setView)}
          />
        </div>
        <div className="lg:justify-self-end">
          {can("data.export") && <ExportButton dataset="emails" params={filters} />}
        </div>
      </div>
      {metaError && <Alert type="warning" showIcon message={metaError} className="!mb-4" />}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(5,minmax(0,1fr))_auto] xl:items-end">
        <label className="block text-sm text-slate-600">
          Airport
          <Select
            showSearch
            allowClear
            className="!mt-1 !block w-full"
            placeholder="Type an ICAO code or a name"
            filterOption={false}
            value={airport?.value}
            options={shownAirports}
            onSearch={airportSearch.search}
            onChange={chooseAirport}
            notFoundContent={null}
          />
        </label>
        <label className="block text-sm text-slate-600">
          Kind
          <Select
            mode="multiple"
            allowClear
            maxTagCount="responsive"
            placeholder="Any kind"
            className="!mt-1 !block w-full"
            value={kinds}
            options={EMAIL_KINDS.map(({ value, label }) => ({ value, label }))}
            onChange={filter(setKinds)}
          />
        </label>
        <label className="block text-sm text-slate-600">
          Sent by
          <Select
            allowClear
            placeholder="Anyone"
            className="!mt-1 !block w-full"
            value={triggeredBy ?? undefined}
            options={TRIGGERS}
            onChange={(value: string | undefined) => filter(setTriggeredBy)(value ?? null)}
          />
        </label>
        <label className="block text-sm text-slate-600">
          Sent between
          <DatePicker.RangePicker
            className="!mt-1 !flex w-full"
            format="D MMM YYYY"
            allowEmpty={[true, true]}
            placeholder={["Any day", "Any day"]}
            separator={<span className="text-slate-400">to</span>}
            value={range}
            onChange={(value) => filter(setRange)(value && (value[0] || value[1]) ? [value[0], value[1]] : null)}
          />
        </label>
        <label className="block text-sm text-slate-600">
          Order
          <Select<Sort> className="!mt-1 !block w-full" value={sort} options={SORTS} onChange={filter(setSort)} />
        </label>
        <div className="flex items-center gap-3 xl:pb-1">
          <label className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-600">
            <ToggleSwitch size="small" checked={hasBounces} onChange={filter(setHasBounces)} /> Only with bounces
          </label>
          {filtered && (
            <Button type="link" className="!px-0" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>
      </div>
      {airportSearch.lookupError && <Alert type="error" showIcon message={airportSearch.lookupError} className="!mb-3" />}
      {error && <Alert type="error" showIcon message={error} className="!mb-3" />}

      <div ref={tableCard} className={`overflow-hidden rounded-xl border border-brand-100 bg-white ${LIFT} ${TABLE_HEAD}`}>
        <ConfigProvider theme={TABLE_THEME}>
          <Table<EmailListItem>
            rowKey="id"
            loading={loading}
            dataSource={result?.items ?? []}
            // The rows scroll inside the card under a fixed header, the card ending at the bottom of the window.
            scroll={{ x: "max-content", y: tableHeight }}
            rowClassName="cursor-pointer"
            onRow={(row) => ({ onClick: () => navigate(`/onboarding/emails/${row.id}`) })}
            locale={{ emptyText: filtered || view !== "all" ? "No emails match." : "No emails yet." }}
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
                    <div className="max-w-48 truncate font-medium text-slate-800">{row.airport.name}</div>
                    <Link
                      to={`/onboarding/airports/${row.airport.id}`}
                      className="mt-1 inline-block rounded-md bg-brand-50 px-1.5 py-0.5 font-mono text-xs font-semibold !text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {row.airport.icaoCode}
                    </Link>
                  </div>
                ),
              },
              {
                title: "Email",
                key: "email",
                render: (_, row) => (
                  <div className="max-w-md">
                    <div className="truncate font-medium text-slate-800" title={row.subject || undefined}>
                      {row.subject || "(no subject)"}
                    </div>
                    <div className="text-xs text-slate-500">{kindText(row)}</div>
                  </div>
                ),
              },
              {
                title: "Status",
                dataIndex: "status",
                render: (value: string, row) => (
                  <div>
                    <EmailStatusTag status={value} recipients={row.recipients} />
                    {row.attemptCount > 1 && <div className="mt-1 text-xs text-slate-500">{row.attemptCount} tries</div>}
                  </div>
                ),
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
                    {row.recipients.bounced > 0 && <div className="text-xs text-red-600">{row.recipients.bounced} bounced</div>}
                  </div>
                ),
              },
              {
                title: "Sent",
                key: "sent",
                className: "whitespace-nowrap",
                render: (_, row) => (
                  <div>
                    <div>{row.sentAt ? formatDateTime(row.sentAt) : "Not sent"}</div>
                    <div className="text-xs text-slate-500">created {formatDateTime(row.createdAt)}</div>
                  </div>
                ),
              },
              { title: "Sent by", key: "triggeredBy", className: "whitespace-nowrap", render: (_, row) => triggeredText(row) },
            ]}
          />
        </ConfigProvider>
      </div>
    </div>
  );
};

export default Emails;
