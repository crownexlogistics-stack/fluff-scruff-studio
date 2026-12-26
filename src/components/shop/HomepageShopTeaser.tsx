import { ArrowRight } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { homepageShopProducts } from "@/lib/shop";
import { productSlug } from "@/lib/shopSearch";
import { PublicProductCard } from "./PublicProductCard";
import type { PublicShopProduct } from "./publicShopData";

/** Up to two website products for the homepage, in-stock first. Hidden only when none are switched on. */
export function HomepageShopTeaser({ products }: { products: PublicShopProduct[] }) {
  const navigate = useNavigate();
  const featured = homepageShopProducts(products);

  if (featured.length === 0) return null;

  return (
    <section data-testid="homepage-shop-teaser" aria-labelledby="homepage-shop-heading" className="bg-secondary/25 py-10 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-5 flex flex-col items-start gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h2 id="homepage-shop-heading" className="font-heading text-2xl text-foreground sm:text-3xl">
            From our reception shop
          </h2>
          <Link to="/salon-shop" className="inline-flex items-center gap-1.5 font-body text-sm font-bold text-accent underline-offset-4 hover:underline">
            See the whole shop
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid max-w-3xl grid-cols-2 gap-3 sm:gap-5">
          {featured.map((product) => (
            <PublicProductCard
              key={product.short_name}
              product={product}
              onOpen={(item) => navigate(`/salon-shop?item=${productSlug(item.short_name)}`)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
