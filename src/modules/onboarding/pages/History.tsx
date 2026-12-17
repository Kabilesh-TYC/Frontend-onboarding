import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, DatePicker, Select } from "antd";
import type { Dayjs } from "dayjs";
import pyservices from "../../../pyservices/client";
import { AccessContext, useCan } from "../access";
import ChangeSetTable, { CHANGE_ACTIONS } from "../components/ChangeSetTable";
import ExportButton from "../components/ExportButton";
import PillNav from "../components/PillNav";
import { errorText } from "../format";
import { SOURCE_HEADLINES } from "../historyLabels";
import { useMeta } from "../meta";
import type { AirportListItem, ChangeSetItem, Option, Page } from "../types";

const PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 300;

type Module = "onboarding" | "core";

const ACTOR_TYPES: Option[] = [
  { value: "admin", label: "An admin" },
  { value: "airport", label: "The airport" },
  { value: "system", label: "Automatic" },
];

const MODULES: { value: Module; label: string }[] = [
  { value: "onboarding", label: "Onboarding data" },
  { value: "core", label: "Settings and access" },
];

/** A RangePicker end as "YYYY-MM-DD", or null when open or cleared. */
const day = (value: Dayjs | null | undefined): string | null => (value ? value.format("YYYY-MM-DD") : null);

/**
 * PRD API §15.1 GET /history (`history.view`, B47), newest first, with filters: source (empty = the API default, which
 * leaves out `access`), actor type, date range (days in the mailing timezone), airport. For role "superadmin" a
 * toggle sends `module=core` (settings, permissions, superadmins), where the airport filter matches nothing and is
 * hidden. B48: only change sets with changed / removed fields unless "Show creations and access" is on; with an
 * airport filter the rows and their details are airport-scoped. Read only. Export (§20.1, `data.export` besides
 * `history.view`) sends the same filters (B49).
 */
const History = () => {
  const { isSuperadmin } = useContext(AccessContext);
  const can = useCan();
  const { meta, metaError } = useMeta();
  const [result, setResult] = useState<Page<ChangeSetItem> | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [module, setModule] = useState<Module>("onboarding");
  const [sources, setSources] = useState<string[]>([]);
  const [actorType, setActorType] = useState<string | null>(null);
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [airport, setAirport] = useState<Option | null>(null);
  const [showAll, setShowAll] = useState(false); // B48: off = only changed / removed
  const [airportOptions, setAirportOptions] = useState<Option[]>([]);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const searchTimer = useRef<number | undefined>(undefined);
  const searchSeq = useRef(0);

  const core = isSuperadmin && module === "core";
  const source = sources.join(",");
  const airportId = core ? null : airport?.value ?? null;
  const occurredFrom = day(range?.[0]);
  const occurredTo = day(range?.[1]);

  /** The §15.1 filters the list sends (and the export, §20.1). */
  const filters = useMemo(() => {
    const params: Record<string, string> = {};
    if (source) params.source = source;
    if (actorType) params.actorType = actorType;
    if (occurredFrom) params.occurredFrom = occurredFrom;
    if (occurredTo) params.occurredTo = occurredTo;
    if (airportId) params.airportId = airportId;
    if (core) params.module = "core";
    // O19: the core view (settings, permissions, superadmins) is not narrowed to the airport change actions.
    if (!showAll && !core) params.actions = CHANGE_ACTIONS;
    return params;
  }, [source, actorType, occurredFrom, occurredTo, airportId, core, showAll]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await pyservices.get<Page<ChangeSetItem>>("/onboarding/history", {
        params: { ...filters, page, limit: PAGE_SIZE },
      });
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => () => window.clearTimeout(searchTimer.current), []);

  /** GET /airports?q=…&limit=20, debounced; only the newest answer is used. */
  const searchAirports = (text: string) => {
    window.clearTimeout(searchTimer.current);
    const q = text.trim().slice(0, 100);
    if (!q) return;
    searchTimer.current = window.setTimeout(async () => {
      const seq = ++searchSeq.current;
      try {
        const { data } = await pyservices.get<Page<AirportListItem>>("/onboarding/airports", { params: { q, limit: 20 } });
        if (seq !== searchSeq.current) return;
        setAirportOptions(data.items.map((item) => ({ value: item.id, label: `${item.icaoCode} · ${item.name}` })));
        setLookupError(null);
      } catch (err) {
        if (seq === searchSeq.current) setLookupError(errorText(err));
      }
    }, SEARCH_DELAY_MS);
  };

  // Every filter change starts again at page 1.
  const filter =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  // The chosen airport stays selectable (with its label) after a new search.
  const shownAirports = airport
    ? [airport, ...airportOptions.filter((option) => option.value !== airport.value)]
    : airportOptions;

  const sourceOptions = (meta?.historySources ?? []).map((option) => ({
    value: option.value,
    label: SOURCE_HEADLINES[option.value] ?? option.label,
  }));
  const filtered = sources.length > 0 || actorType !== null || range !== null || airport !== null;
  const clearFilters = () => {
    setSources([]);
    setActorType(null);
    setRange(null);
    setAirport(null);
    setPage(1);
  };
  const total = result?.total;

  return (
    <div className="p-4 md:p-6">
      {/* Title, the views in the middle, the actions on the right (as Emails). */}
      <div className="mb-5 mt-3 grid grid-cols-1 items-center gap-3 lg:grid-cols-[1fr_auto_1fr]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-800">History</h1>
          {total !== undefined && (
            <div className="text-xs text-slate-500">
              {total} change{total === 1 ? "" : "s"}
            </div>
          )}
        </div>
        <div className="lg:justify-self-center">
          {isSuperadmin && (
            <PillNav<Module> ariaLabel="History to show" value={module} options={MODULES} onChange={filter(setModule)} />
          )}
        </div>
        <div className="lg:justify-self-end">
          {can("data.export") && <ExportButton dataset="history" params={filters} />}
        </div>
      </div>
      {metaError && <Alert type="warning" showIcon message={metaError} className="!mb-4" />}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_auto] xl:items-end">
        {!core && (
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
              onSearch={searchAirports}
              onChange={(value: string | undefined) =>
                filter(setAirport)(shownAirports.find((option) => option.value === value) ?? null)
              }
              notFoundContent={null}
            />
          </label>
        )}
        <label className="block text-sm text-slate-600">
          What happened
          <Select
            mode="multiple"
            allowClear
            maxTagCount="responsive"
            placeholder="Anything"
            className="!mt-1 !block w-full"
            value={sources}
            options={sourceOptions}
            onChange={filter(setSources)}
          />
        </label>
        <label className="block text-sm text-slate-600">
          Done by
          <Select
            allowClear
            placeholder="Anyone"
            className="!mt-1 !block w-full"
            value={actorType ?? undefined}
            options={ACTOR_TYPES}
            onChange={(value: string | undefined) => filter(setActorType)(value ?? null)}
          />
        </label>
        <label className="block text-sm text-slate-600">
          Between
          <DatePicker.RangePicker
            className="!mt-1 !flex w-full"
            format="D MMM YYYY"
            allowEmpty={[true, true]}
            separator={<span className="text-slate-400">to</span>}
            placeholder={["Any day", "Any day"]}
            value={range}
            onChange={(value) => filter(setRange)(value && (value[0] || value[1]) ? [value[0], value[1]] : null)}
          />
        </label>
        <div className={core ? "hidden xl:block" : ""}>
          {filtered && (
            <Button type="link" className="!px-0" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>
      </div>
      {lookupError && <Alert type="error" showIcon message={lookupError} className="!mb-3" />}
      {error && <Alert type="error" showIcon message={error} className="!mb-3" />}

      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        {/* Remounted when the airport scope changes, so no expanded row keeps a detail of the other scope. */}
        <ChangeSetTable
          key={airportId ?? ""}
          result={result}
          loading={loading}
          page={page}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          sources={meta?.historySources}
          showAll={showAll}
          onShowAllChange={core ? undefined : filter(setShowAll)}
          scopeAirportId={airportId}
          hideAirport={core}
        />
      </div>
    </div>
  );
};

export default History;
