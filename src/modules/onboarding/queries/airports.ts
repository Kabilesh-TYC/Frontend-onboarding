import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { errorBody } from "../format";
import type { Airport, AirportListItem, AnswerSet, AnswerSetListItem, Cycle, CycleDetail, Page, Recipient, ReplyListItem, Vendor } from "../types";
import { getData, type ListParams } from "./fetch";

/**
 * Airports (PRD API §7) and what hangs off one airport. Every key of one airport starts with `airportKeys.detail(id)`,
 * so the airport's parts (its recipients, cycles, answers, vendors, cycle emails) are grouped under it.
 * `airportKeys.lists()` covers the Airports page for every set of filters.
 */
export const airportKeys = {
  all: ["airports"] as const,
  lists: () => [...airportKeys.all, "list"] as const,
  list: (params: ListParams) => [...airportKeys.lists(), params] as const,
  detail: (id: string) => [...airportKeys.all, "detail", id] as const,
  part: (id: string, part: string) => [...airportKeys.detail(id), part] as const,
  cycle: (id: string, cycleId: string) => [...airportKeys.detail(id), "cycle", cycleId] as const,
  search: (q: string) => [...airportKeys.all, "search", q] as const,
};

const base = (id: string) => `/onboarding/airports/${id}`;

/** The Airports page: one page of airports for the filters, sort and page in `params` (§7.1). */
export const airportListQuery = (params: ListParams) =>
  queryOptions({
    queryKey: airportKeys.list(params),
    placeholderData: keepPreviousData, // a list keeps the shown page while the next one loads
    queryFn: () => getData<Page<AirportListItem>>("/onboarding/airports", params),
  });

/** The first 20 airports matching a typed ICAO code or name (GET /airports?q=…), for the airport search boxes. */
export const airportSearchQuery = (q: string) =>
  queryOptions({
    queryKey: airportKeys.search(q),
    placeholderData: keepPreviousData, // the last options stay while the next search loads
    queryFn: () => getData<Page<AirportListItem>>("/onboarding/airports", { q, limit: 20 }).then((data) => data.items),
  });

export const airportQuery = (id: string) =>
  queryOptions({
    queryKey: airportKeys.detail(id),
    queryFn: () => getData<Airport>(base(id)),
  });

export const airportRecipientsQuery = (id: string) =>
  queryOptions({
    queryKey: airportKeys.part(id, "recipients"),
    queryFn: () => getData<{ items: Recipient[] }>(`${base(id)}/recipients`).then((data) => data.items),
  });

export const airportCyclesQuery = (id: string) =>
  queryOptions({
    queryKey: airportKeys.part(id, "cycles"),
    queryFn: () => getData<{ items: Cycle[] }>(`${base(id)}/cycles`).then((data) => data.items),
  });

/** Newest first. */
export const airportAnswerSetsQuery = (id: string) =>
  queryOptions({
    queryKey: airportKeys.part(id, "answer-sets"),
    queryFn: () => getData<{ items: AnswerSetListItem[] }>(`${base(id)}/answer-sets`).then((data) => data.items),
  });

/**
 * §11.7 the current answers, or null: a 404 `no_current_answers` means the set stopped being current since the airport
 * was read. Only asked for when the airport has a current set.
 */
export const airportAnswersQuery = (id: string) =>
  queryOptions({
    queryKey: airportKeys.part(id, "answers"),
    queryFn: () =>
      getData<AnswerSet>(`${base(id)}/answers`).catch((err: unknown) => {
        if (errorBody(err)?.code === "no_current_answers") return null;
        throw err;
      }),
  });

/** The replies a Manual Entry can be made from, and the request still waiting for the airport's answer (B89, B90). */
export const manualEntryRepliesQuery = (id: string) =>
  queryOptions({
    queryKey: airportKeys.part(id, "manual-entry-replies"),
    queryFn: () =>
      getData<{ items: ReplyListItem[]; awaitingCycle: Cycle | null }>(`${base(id)}/manual-entry/replies`),
  });

/** B107: the airport's third-party vendors. */
export const airportVendorsQuery = (id: string) =>
  queryOptions({
    queryKey: airportKeys.part(id, "vendors"),
    queryFn: () => getData<{ items: Vendor[] }>(`${base(id)}/vendors`).then((data) => data.items),
  });

/** §9.5 one cycle with its emails (oldest first), kept under its airport. */
export const cycleQuery = (airportId: string, cycleId: string) =>
  queryOptions({
    queryKey: airportKeys.cycle(airportId, cycleId),
    queryFn: () => getData<CycleDetail>(`/onboarding/cycles/${cycleId}`),
  });
