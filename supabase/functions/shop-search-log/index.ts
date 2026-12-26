// Keeps an anonymous note of what visitors search for on the public shop page.
// Stores no IP address, user id or device details, and never reads them.
// Always answers 200: the shop page must never wait for or fail on this.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { cleanSearchText, overCap, safeCount } from "../_shared/shopSearchText.ts";

const OPEN_WINDOW_MS = 2 * 60 * 60 * 1000;

const SearchSchema = z.object({
  query: z.string().max(200),
  match_count: z.number().optional(),
  in_stock_match_count: z.number().optional(),
  department: z.string().max(80).nullable().optional(),
});
const OpenedSchema = z.object({ opened: z.string().uuid() });

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ saved: false });

  try {
    const text = await req.text();
    if (text.length > 1000) return json({ saved: false });
    const body = JSON.parse(text);
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // "The visitor opened a product after this search": marks one recent entry, once.
    const opened = OpenedSchema.safeParse(body);
    if (opened.success) {
      await supabase
        .from("shop_search_log")
        .update({ opened_product: true })
        .eq("id", opened.data.opened)
        .eq("opened_product", false)
        .gte("searched_at", new Date(Date.now() - OPEN_WINDOW_MS).toISOString());
      return json({ saved: true });
    }

    const parsed = SearchSchema.safeParse(body);
    if (!parsed.success) return json({ saved: false });
    const clean = cleanSearchText(parsed.data.query);
    if (!clean) return json({ saved: false });

    const now = Date.now();
    const recent = (ms: number) =>
      supabase
        .from("shop_search_log")
        .select("id", { count: "exact", head: true })
        .gte("searched_at", new Date(now - ms).toISOString());
    const [minute, day] = await Promise.all([recent(60_000), recent(86_400_000)]);
    if (minute.error || day.error) throw minute.error ?? day.error;
    if (overCap(minute.count ?? 0, day.count ?? 0)) return json({ saved: false });

    const matches = safeCount(parsed.data.match_count);
    const department = parsed.data.department?.replace(/\s+/g, " ").trim() || null;
    const { data, error } = await supabase
      .from("shop_search_log")
      .insert({
        query: clean.query,
        query_clean: clean.query_clean,
        match_count: matches,
        in_stock_match_count: Math.min(matches, safeCount(parsed.data.in_stock_match_count)),
        department,
      })
      .select("id")
      .single();
    if (error) throw error;
    return json({ saved: true, id: data.id });
  } catch (e) {
    console.error("shop-search-log failed:", e instanceof Error ? e.message : "unknown error");
    return json({ saved: false });
  }
});
