import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { errorText } from "./format";
import { airportSearchQuery } from "./queries/airports";
import type { Option } from "./types";

const SEARCH_DELAY_MS = 300;

/** "VABB · Mumbai" (the label of an airport option). */
export const airportLabel = (airport: { icaoCode: string; name: string }): string =>
  `${airport.icaoCode} · ${airport.name}`;

/**
 * The airport search behind the "Type an ICAO code or a name" boxes: `search(text)` searches once the typing pauses
 * (300 ms), and the options are that search's airports. An emptied box keeps the last options; `clear()` empties them.
 * Searches are cached (queries/airports.ts), so typing the same text again doesn't ask the server again.
 */
export const useAirportSearch = (): {
  options: Option[];
  lookupError: string | null;
  search: (text: string) => void;
  clear: () => void;
} => {
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    const text = typed.trim().slice(0, 100);
    if (!text) return;
    const timer = window.setTimeout(() => setQ(text), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const { data, error } = useQuery({
    ...airportSearchQuery(q),
    enabled: q !== "",
    placeholderData: keepPreviousData, // the last options stay while the next search loads
  });
  const options = q ? (data ?? []).map((airport) => ({ value: airport.id, label: airportLabel(airport) })) : [];

  const clear = () => {
    setTyped("");
    setQ("");
  };

  return { options, lookupError: q && error ? errorText(error) : null, search: setTyped, clear };
};
