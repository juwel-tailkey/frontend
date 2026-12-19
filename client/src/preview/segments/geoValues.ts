import { useEffect, useState } from "react";

import { authFetchJson } from "../../auth/api";
import { isNotBuiltYet } from "../useSampleReport";
import { GA_COUNTRIES } from "./countries";

/**
 * Where the Country and City dropdowns get their options.
 *
 * Preferred (added in app-backend, feature/segment-values-and-estimate):
 *   GET /api/segments/values?attribute=country|city[&country=Japan][&search=tok][&limit=50]
 *   → { values: Array<{ value: string; sessions: number }>, total?: number, days?: number }
 *   Distinct geo.country / geo.city from the project's GA4 export over the
 *   last 90 days: the exact strings the segment filter compares against.
 *
 * When that endpoint isn't deployed yet:
 *   Country → GET /api/charts/country-sessions (existing; top 50 countries in
 *   the project's data) plus Google's full country list.
 *   City → typed by hand, as on the current page.
 */

export type GeoOption = { value: string; sessions: number | null };
export type GeoSource = "values" | "country-sessions" | "list-only" | "none";
export type GeoOptions = { loading: boolean; options: GeoOption[]; source: GeoSource; total?: number };

const LOOKBACK_DAYS = 90;

function lookback(): { start: string; end: string } {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - (LOOKBACK_DAYS - 1));
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { start: iso(start), end: iso(end) };
}

let valuesEndpoint: boolean | null = null;
const cache = new Map<string, Promise<{ values: GeoOption[]; total?: number }>>();

function fetchValues(params: Record<string, string>): Promise<{ values: GeoOption[]; total?: number }> {
  const query = new URLSearchParams(params).toString();
  let request = cache.get(query);
  if (!request) {
    request = authFetchJson<{ values: GeoOption[]; total?: number }>(`/api/segments/values?${query}`);
    cache.set(query, request);
    request.catch(() => cache.delete(query));
  }
  return request;
}

let countryFallback: Promise<GeoOption[]> | null = null;
function fetchCountrySessions(): Promise<GeoOption[]> {
  if (!countryFallback) {
    const { start, end } = lookback();
    countryFallback = authFetchJson<{ countries: Array<{ country: string; sessions: number }> }>(
      `/api/charts/country-sessions?start=${start}&end=${end}`
    ).then((data) =>
      data.countries.filter((c) => c.country && c.country !== NOT_SET).map((c) => ({ value: c.country, sessions: c.sessions }))
    );
    countryFallback.catch(() => {
      countryFallback = null;
    });
  }
  return countryFallback;
}

const NOT_SET = "(not set)";

/**
 * Names GA has used for the same country as another entry in GA_COUNTRIES.
 * GA's older exports say "Turkey"; the current list says "Türkiye". When one
 * spelling is in the project's data, the other is left out of the rest of the
 * list so the country appears once, under the spelling the data uses.
 */
const SAME_COUNTRY: Record<string, string[]> = {
  Turkey: ["Türkiye", "Turkiye"],
  Türkiye: ["Turkey", "Turkiye"],
  Turkiye: ["Turkey", "Türkiye"],
};

/** Countries in the project's data first (with sessions), then every other country Google lists. */
function withFullList(found: GeoOption[]): GeoOption[] {
  const seen = new Set(found.flatMap((o) => [o.value, ...(SAME_COUNTRY[o.value] ?? [])]));
  return [...found, ...GA_COUNTRIES.filter((name) => !seen.has(name)).map((value) => ({ value, sessions: null }))];
}

export function useCountryOptions(): GeoOptions {
  const [state, setState] = useState<GeoOptions>({ loading: true, options: withFullList([]), source: "list-only" });

  useEffect(() => {
    let live = true;
    const fallback = () =>
      fetchCountrySessions()
        .then((found) => live && setState({ loading: false, options: withFullList(found), source: "country-sessions" }))
        .catch(() => live && setState({ loading: false, options: withFullList([]), source: "list-only" }));

    if (valuesEndpoint === false) {
      void fallback();
    } else {
      fetchValues({ attribute: "country", limit: "300" })
        .then((data) => {
          valuesEndpoint = true;
          if (live) setState({ loading: false, options: withFullList(data.values), source: "values", total: data.total });
        })
        .catch((error: unknown) => {
          if (isNotBuiltYet(error)) valuesEndpoint = false;
          void fallback();
        });
    }
    return () => {
      live = false;
    };
  }, []);

  return state;
}

/** Cities from the project's data, narrowed to a country when the segment has one, and searched on the server. */
export function useCityOptions(country: string | null, search: string): GeoOptions {
  const [state, setState] = useState<GeoOptions>({ loading: valuesEndpoint !== false, options: [], source: valuesEndpoint === false ? "none" : "values" });

  useEffect(() => {
    if (valuesEndpoint === false) {
      setState({ loading: false, options: [], source: "none" });
      return;
    }
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    const timer = window.setTimeout(() => {
      const params: Record<string, string> = { attribute: "city", limit: "50" };
      if (country) params.country = country;
      if (search.trim()) params.search = search.trim();
      fetchValues(params)
        .then((data) => {
          valuesEndpoint = true;
          if (live) setState({ loading: false, options: data.values, source: "values", total: data.total });
        })
        .catch((error: unknown) => {
          if (isNotBuiltYet(error)) valuesEndpoint = false;
          if (live) setState({ loading: false, options: [], source: "none" });
        });
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [country, search]);

  return state;
}
