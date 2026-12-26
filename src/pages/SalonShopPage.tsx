import { CustomerMenu } from "@/components/CustomerMenu";
import { useEffect, useMemo } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { SearchX, ShoppingBag } from "lucide-react";
import logo from "@/assets/logo-transparent.png";
import { Skeleton } from "@/components/ui/skeleton";
import { PublicDepartmentBar } from "@/components/shop/PublicDepartmentBar";
import { PublicProductCard } from "@/components/shop/PublicProductCard";
import { PublicProductDetail } from "@/components/shop/PublicProductDetail";
import { PublicSearchBox } from "@/components/shop/PublicSearchBox";
import { usePublicShop, type PublicShopProduct } from "@/components/shop/publicShopData";
import { useShopSearchLogger } from "@/components/shop/searchLogData";
import { closestProducts, productSlug, searchProducts } from "@/lib/shopSearch";

const DESCRIPTION = "Grooming products available at Fluff & Scruff Grooming Studio. Available in the salon only, no delivery.";
const GRID = "grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 xl:grid-cols-4";
const BOOK = "rounded-full bg-accent font-body font-bold text-primary-foreground transition-all duration-300 hover:bg-accent/90 active:scale-[0.96]";

/** Public, read-only shop window. No basket, no sign-in, no buying. */
export default function SalonShopPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const { data, isLoading } = usePublicShop();
  const products = useMemo(() => data?.products ?? [], [data]);

  const query = params.get("q") ?? "";
  const itemSlug = params.get("item");

  useEffect(() => {
    const previousTitle = document.title;
    const meta = document.querySelector('meta[name="description"]');
    const previousDescription = meta?.getAttribute("content") ?? null;
    document.title = "Salon Shop | Fluff & Scruff Grooming Studio";
    meta?.setAttribute("content", DESCRIPTION);
    return () => {
      document.title = previousTitle;
      if (previousDescription !== null) meta?.setAttribute("content", previousDescription);
    };
  }, []);

  const departments = useMemo(
    () => (data?.departments ?? [])
      .map((name) => ({ name, count: products.filter((p) => p.department === name).length }))
      .filter((d) => d.count > 0),
    [data, products],
  );
  const department = departments.some((d) => d.name === params.get("dept")) ? params.get("dept") : null;

  const inDepartment = useMemo(() => (department ? products.filter((p) => p.department === department) : products), [products, department]);
  const results = useMemo(() => searchProducts(inDepartment, query), [inDepartment, query]);
  const searching = query.trim().length > 0;
  const suggestions = useMemo(
    () => (searching && results.length === 0 ? closestProducts(products, query) : []),
    [searching, results, products, query],
  );
  // Anonymous note of the search, sent in the background after a typing pause or a search press.
  const searchLog = useShopSearchLogger({
    query, department, matches: results.length, inStock: results.filter((p) => p.in_stock).length, ready: !isLoading && products.length > 0,
  });

  const openProduct = itemSlug ? products.find((p) => productSlug(p.short_name) === itemSlug) ?? null : null;

  const setParam = (key: string, value: string | null) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });

  const open = (product: PublicShopProduct) => {
    if (searching) searchLog.markOpened();
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("item", productSlug(product.short_name));
      return next;
    }, { state: { shopItem: true } });
  };

  // The phone's back button closes the detail view and stays on the shop.
  const close = () => {
    if ((location.state as { shopItem?: boolean } | null)?.shopItem) navigate(-1);
    else setParam("item", null);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <nav className="sticky top-0 z-40 border-b border-border/10 bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" aria-label="Fluff & Scruff home" className="flex items-center gap-2.5">
            <img src={logo} alt="Fluff & Scruff" className="h-10 w-auto sm:h-12" />
            <div className="hidden sm:block">
              <p className="font-heading text-base leading-tight">Fluff &amp; Scruff</p>
              <p className="font-body text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Grooming Studio</p>
            </div>
          </Link>
          <div className="flex items-center gap-3">
          <button type="button" onClick={() => navigate("/book")} className={`${BOOK} px-6 py-2.5 text-sm`}>Book Now</button>
            <CustomerMenu />
          </div>
        </div>
      </nav>

      <header className="bg-gradient-to-b from-secondary/70 to-background">
        <div className="mx-auto max-w-6xl px-4 pb-5 pt-8 sm:px-6 sm:pb-8 sm:pt-14">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent">Fluff &amp; Scruff</p>
          <h1 className="mt-1 font-heading text-4xl leading-tight sm:text-6xl">Salon Shop</h1>
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-background/80 px-4 py-2 text-sm font-semibold shadow-sm sm:text-base">
            <ShoppingBag className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            Available in the salon only, no delivery
          </p>
        </div>
      </header>

      {!isLoading && products.length === 0 ? (
        <main className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6">
          <div className="rounded-3xl border bg-card px-6 py-12 text-center shadow-sm">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-primary/10 text-primary">
              <ShoppingBag className="h-8 w-8" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-heading text-2xl">Our shop shelf is being stocked</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">Please ask in the salon to see what we have for your dog.</p>
            <Link to="/book" className="mt-6 inline-block text-sm font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground">Book a grooming appointment</Link>
          </div>
        </main>
      ) : (
        <>
          <div className="sticky top-16 z-30 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
            <div className="mx-auto max-w-6xl px-4 py-3 sm:px-6">
              <PublicSearchBox value={query} onChange={(value) => setParam("q", value || null)} onSubmit={searchLog.logNow} />
            </div>
          </div>

          <main className="mx-auto max-w-6xl px-4 pb-20 pt-2 sm:px-6 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10 lg:pt-6">
            <aside className="mb-5 lg:sticky lg:top-40 lg:mb-0 lg:self-start">
              {isLoading
                ? <div className="flex gap-2 lg:flex-col">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-11 w-28 rounded-full lg:w-full" />)}</div>
                : departments.length > 0 && (
                  <PublicDepartmentBar departments={departments} total={products.length} selected={department} onSelect={(name) => setParam("dept", name)} />
                )}
            </aside>

            <section aria-live="polite" className="min-w-0">
              {isLoading ? (
                <div className={GRID}>{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="aspect-[0.66] rounded-3xl" />)}</div>
              ) : results.length > 0 ? (
                <>
                  <p className="mb-4 text-sm font-semibold text-muted-foreground" data-testid="public-shop-count">
                    {searching
                      ? `${results.length} ${results.length === 1 ? "result" : "results"} for “${query.trim()}”${department ? ` in ${department}` : ""}`
                      : `${results.length} ${results.length === 1 ? "product" : "products"}${department ? ` in ${department}` : ""}`}
                  </p>
                  <div className={GRID}>
                    {results.map((product, i) => <PublicProductCard key={`${product.short_name}-${i}`} product={product} onOpen={open} />)}
                  </div>
                </>
              ) : (
                <>
                  <div className="mb-6 flex items-start gap-4 rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-secondary text-accent">
                      <SearchX className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="font-heading text-xl leading-tight">We don't have that exact item, here is what we have instead</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {searching ? <>Nothing matched “{query.trim()}”. Ask us in the salon and we will try to help.</> : "Nothing in this department right now."}
                      </p>
                    </div>
                  </div>
                  <div className={GRID}>
                    {(suggestions.length ? suggestions : products.slice(0, 4)).map((product, i) => (
                      <PublicProductCard key={`${product.short_name}-${i}`} product={product} onOpen={open} />
                    ))}
                  </div>
                </>
              )}
            </section>
          </main>

          <footer className="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
            <p className="text-center text-xs text-muted-foreground" data-testid="public-shop-privacy">
              We keep an anonymous note of what people search for, to help us choose what to stock. No personal details are saved.
            </p>
          </footer>
        </>
      )}

      {openProduct && <PublicProductDetail product={openProduct} onClose={close} />}
    </div>
  );
}
