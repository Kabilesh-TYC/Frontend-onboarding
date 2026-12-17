import { useEffect, useRef, useState } from "react";
import pyservices from "../../pyservices/client";
import { errorText } from "./format";
import type { AirportListItem, Option, Page } from "./types";

const SEARCH_DELAY_MS = 300;

/** "VABB · Mumbai" (the label of an airport option). */
export const airportLabel = (airport: { icaoCode: string; name: string }): string =>
  `${airport.icaoCode} · ${airport.name}`;

/**
 * The debounced airport search of History.tsx: `search(text)` calls GET /airports?q=…&limit=20 after a pause; only
 * the newest answer is used.
 */
export const useAirportSearch = (): {
  options: Option[];
  lookupError: string | null;
  search: (text: string) => void;
} => {
  const [options, setOptions] = useState<Option[]>([]);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const seq = useRef(0);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const search = (text: string) => {
    window.clearTimeout(timer.current);
    const q = text.trim().slice(0, 100);
    if (!q) return;
    timer.current = window.setTimeout(async () => {
      const current = ++seq.current;
      try {
        const { data } = await pyservices.get<Page<AirportListItem>>("/onboarding/airports", { params: { q, limit: 20 } });
        if (current !== seq.current) return;
        setOptions(data.items.map((item) => ({ value: item.id, label: airportLabel(item) })));
        setLookupError(null);
      } catch (err) {
        if (current === seq.current) setLookupError(errorText(err));
      }
    }, SEARCH_DELAY_MS);
  };

  return { options, lookupError, search };
};
