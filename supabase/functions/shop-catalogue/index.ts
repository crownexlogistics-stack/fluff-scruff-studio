// Public, read-only catalogue for the website shop page. The only public door into the Shop.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { publicDepartments, toPublicProducts, type CatalogueRow } from "../_shared/shopCatalogue.ts";

const PHOTO_BUCKET = "shop-products";
const PHOTO_LINK_SECONDS = 3600;

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data, error } = await supabase.rpc("shop_public_catalogue_v2");
    if (error) throw error;
    const rows = (data ?? []) as CatalogueRow[];

    const paths = rows.map((r) => r.photo_path).filter((p): p is string => Boolean(p));
    const urls = new Map<string, string>();
    if (paths.length) {
      const { data: signed, error: signError } = await supabase.storage
        .from(PHOTO_BUCKET)
        .createSignedUrls(paths, PHOTO_LINK_SECONDS);
      if (signError) console.error("shop-catalogue photo links failed:", signError.message);
      (signed ?? []).forEach((s) => {
        if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
      });
    }

    return json({ products: toPublicProducts(rows, urls), departments: publicDepartments(rows) });
  } catch (e) {
    console.error("shop-catalogue failed:", e instanceof Error ? e.message : "unknown error");
    // The page shows its friendly empty state rather than an error.
    return json({ products: [], departments: [], unavailable: true });
  }
});
