import { useContext, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, DatePicker, Select } from "antd";
import type { Dayjs } from "dayjs";
import { AccessContext, useCan } from "../access";
import { useAirportSearch } from "../airportSearch";
import ChangeSetTable from "../components/ChangeSetTable";
import ExportButton from "../components/ExportButton";
import HistoryHeader, { type HistorySection } from "../components/HistoryHeader";
import MyWork from "../components/MyWork";
import { loadErrorText } from "../format";
import { SOURCE_HEADLINES } from "../historyLabels";
import { useMeta } from "../meta";
import { historyListQuery } from "../queries/history";
import type { Option } from "../types";

const PAGE_SIZE = 50;

const ACTOR_TYPES: Option[] = [
  { value: "admin", label: "An admin" },
  { value: "airport", label: "The airport" },
  { value: "system", label: "Automatic" },
];

/** A RangePicker end as "YYYY-MM-DD", or null when open or cleared. */
const day = (value: Dayjs | null | undefined): string | null => (value ? value.format("YYYY-MM-DD") : null);

/**
 * PRD API §15.1 GET /history (`history.view`, B47), newest first, with filters: source (empty = the API default, which
 * leaves out `access`), actor type, date range (days in the mailing timezone), airport. The
 * section "core" (superadmins only) sends `module=core` (settings, permissions, superadmins), where the airport filter
 * matches nothing and is hidden. B125: everything that happened is listed; the switch adds what was viewed or exported, by asking for every
 * source by name, and is hidden while sources are picked (the filter then decides). With an airport filter the rows
 * and their details are airport-scoped (B48). Read only. Export (§20.1, `data.export` besides
 * `history.view`) sends the same filters (B49).
 */
const Changes = ({
  section,
  onSectionChange,
}: {
  section: Exclude<HistorySection, "mine">;
  onSectionChange: (section: HistorySection) => void;
}) => {
  const can = useCan();
  const { meta, metaError } = useMeta();
  const [page, setPage] = useState(1);

  const [sources, setSources] = useState<string[]>([]);
  const [actorType, setActorType] = useState<string | null>(null);
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [airport, setAirport] = useState<Option | null>(null);
  const [showViews, setShowViews] = useState(false);
  const airportSearch = useAirportSearch();

  const core = section === "core";
  const canShowViews = !core && sources.length === 0 && meta !== null;
  const everySource = meta?.historySources.map((option) => option.value) ?? [];
  const source = (canShowViews && showViews ? everySource : sources).join(",");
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
    return params;
  }, [source, actorType, occurredFrom, occurredTo, airportId, core]);

  const {
    data: result,
    error: loadError,
    isFetching: loading,
  } = useQuery(historyListQuery({ ...filters, page, limit: PAGE_SIZE }));
  const error = loadErrorText(loadError);

  // Every filter change starts again at page 1.
  const filter =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  // The chosen airport stays selectable (with its label) after a new search.
  const shownAirports = airport
    ? [airport, ...airportSearch.options.filter((option) => option.value !== airport.value)]
    : airportSearch.options;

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
      <HistoryHeader section={section} onSectionChange={filter(onSectionChange)} total={total}>
        {can("data.export") && <ExportButton dataset="history" params={filters} />}
      </HistoryHeader>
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
              onSearch={airportSearch.search}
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
            optionFilterProp="label"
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
      {airportSearch.lookupError && <Alert type="error" showIcon message={airportSearch.lookupError} className="!mb-3" />}
      {error && <Alert type="error" showIcon message={error} className="!mb-3" />}

      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        {/* Remounted when the airport scope changes, so no expanded row keeps a detail of the other scope. */}
        <ChangeSetTable
          key={airportId ?? ""}
          result={result ?? null}
          loading={loading}
          page={page}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          sources={meta?.historySources}
          showViews={showViews}
          onShowViewsChange={canShowViews ? filter(setShowViews) : undefined}
          scopeAirportId={airportId}
          hideAirport={core}
        />
      </div>
    </div>
  );
};

/**
 * The history in sections: what the signed-in person did (B127), then every change of the data, and of the settings
 * (superadmins). The section is in the address, so Back from a record returns to it.
 */
const History = () => {
  const { isSuperadmin } = useContext(AccessContext);
  const [searchParams, setSearchParams] = useSearchParams();
  const asked = searchParams.get("section");
  const section: HistorySection = asked === "onboarding" || (asked === "core" && isSuperadmin) ? asked : "mine";
  const setSection = (next: HistorySection) => setSearchParams(next === "mine" ? {} : { section: next }, { replace: true });
  return section === "mine" ? (
    <MyWork onSectionChange={setSection} />
  ) : (
    <Changes section={section} onSectionChange={setSection} />
  );
};

export default History;
