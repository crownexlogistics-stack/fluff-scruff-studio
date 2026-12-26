import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShoppingBag } from "lucide-react";
import logo from "@/assets/logo-transparent.png";
import { Skeleton } from "@/components/ui/skeleton";
import { PublicProductCard } from "@/components/shop/PublicProductCard";
import { usePublicShopProducts } from "@/components/shop/publicShopData";

const DESCRIPTION = "Grooming products available at Fluff & Scruff Grooming Studio. Available in the salon only, no delivery.";

/** Public, read-only shop window. No basket, no sign-in, no buying. */
export default function SalonShopPage() {
  const navigate = useNavigate();
  const { data: products = [], isLoading } = usePublicShopProducts();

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

  const bookButton = "bg-accent font-body text-sm font-bold text-primary-foreground transition-all duration-300 hover:bg-accent/90 active:scale-[0.96]";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <nav className="sticky top-0 z-50 border-b border-border/10 bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" aria-label="Fluff & Scruff home" className="flex items-center gap-2.5">
            <img src={logo} alt="Fluff & Scruff" className="h-10 w-auto sm:h-12" />
            <div className="hidden sm:block">
              <p className="font-heading text-base leading-tight">Fluff &amp; Scruff</p>
              <p className="font-body text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Grooming Studio</p>
            </div>
          </Link>
          <button type="button" onClick={() => navigate("/book")} className={`${bookButton} px-6 py-2.5`} style={{ borderRadius: "30px" }}>
            Book Now
          </button>
        </div>
      </nav>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <header className="mb-6 sm:mb-10">
          <h1 className="font-heading text-3xl sm:text-5xl">Our Salon Shop</h1>
          <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-secondary/60 px-4 py-2 text-sm font-semibold sm:text-base">
            <ShoppingBag className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            Available in the salon only, no delivery
          </p>
        </header>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[0.72] rounded-[1.25rem]" />)}
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-[1.25rem] border bg-card px-6 py-12 text-center shadow-sm">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-primary/10 text-primary">
              <ShoppingBag className="h-8 w-8" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-heading text-2xl">Our shop shelf is being stocked</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">Please ask in the salon to see what we have for your dog.</p>
            <button type="button" onClick={() => navigate("/book")} className={`${bookButton} mt-6 px-8 py-3`} style={{ borderRadius: "30px" }}>
              Book Now
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
            {products.map((product, i) => <PublicProductCard key={`${product.short_name}-${i}`} product={product} />)}
          </div>
        )}
      </main>
    </div>
  );
}
