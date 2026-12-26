import { useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { normaliseText } from "@/lib/shopSearch";

const PAUSE_MS = 1500;
const MAX_PER_VISIT = 20;

type Snapshot = { query: string; department: string | null; matches: number; inStock: number; ready: boolean };

/**
 * Sends an anonymous note of a search after the visitor pauses typing or presses search.
 * Runs in the background, keeps nothing on the visitor's device, and never delays results.
 */
export function useShopSearchLogger(snapshot: Snapshot) {
  const latest = useRef(snapshot);
  latest.current = snapshot;
  const sent = useRef(new Map<string, Promise<string | null>>());
  const opened = useRef(new Set<string>());

  const logNow = useCallback((): Promise<string | null> => {
    const { query, department, matches, inStock, ready } = latest.current;
    const key = normaliseText(query);
    if (!ready || key.length < 3) return Promise.resolve(null);
    const already = sent.current.get(key);
    if (already) return already;
    if (sent.current.size >= MAX_PER_VISIT) return Promise.resolve(null);
    const request = supabase.functions
      .invoke("shop-search-log", { body: { query: query.trim(), match_count: matches, in_stock_match_count: inStock, department } })
      .then(({ data }) => (typeof data?.id === "string" ? (data.id as string) : null))
      .catch(() => null);
    sent.current.set(key, request);
    return request;
  }, []);

  useEffect(() => {
    if (!snapshot.ready || snapshot.query.trim().length < 3) return;
    const timer = window.setTimeout(() => void logNow(), PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [snapshot.query, snapshot.ready, logNow]);

  /** Call when the visitor opens a product: notes that the current search led somewhere. */
  const markOpened = useCallback(() => {
    void logNow().then((id) => {
      if (!id || opened.current.has(id)) return;
      opened.current.add(id);
      void supabase.functions.invoke("shop-search-log", { body: { opened: id } }).catch(() => undefined);
    });
  }, [logNow]);

  return { logNow: () => void logNow(), markOpened };
}

export type SearchReportRow = { label: string; searches: number; opened: number };
export type SearchReport = {
  total: number;
  opened: number;
  zeroTotal: number;
  days: SearchReportRow[];
  top: SearchReportRow[];
  zero: SearchReportRow[];
  outOfStock: SearchReportRow[];
};

/** Managers and directors only: the database refuses everyone else. */
export function useSearchReport(from: string, to: string) {
  return useQuery({
    queryKey: ["shop", "search-report", from, to],
    enabled: Boolean(from && to && from <= to),
    queryFn: async (): Promise<SearchReport> => {
      const { data, error } = await supabase.rpc("shop_search_report", { _from: from, _to: to });
      if (error) throw error;
      const rows = (data ?? []).map((r) => ({ kind: r.kind, label: r.label, searches: Number(r.searches), opened: Number(r.opened) }));
      const of = (kind: string) => rows.filter((r) => r.kind === kind);
      const total = of("total")[0];
      return {
        total: total?.searches ?? 0,
        opened: total?.opened ?? 0,
        zeroTotal: of("zero_total")[0]?.searches ?? 0,
        days: of("day").sort((a, b) => a.label.localeCompare(b.label)),
        top: of("top"),
        zero: of("zero"),
        outOfStock: of("out_of_stock"),
      };
    },
  });
}
