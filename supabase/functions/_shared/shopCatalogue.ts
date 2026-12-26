// The only fields that may ever leave the Shop for the public website.
// Never cost, never stock counts, never internal ids or storage paths.

export type CatalogueRow = {
  short_name: string;
  name: string;
  shelf_price: number | string;
  in_stock: boolean;
  photo_path: string | null;
};

export type PublicProduct = {
  short_name: string;
  name: string;
  price: number;
  in_stock: boolean;
  photo_url: string | null;
};

/** Builds each public product from an allow-list, so an extra column upstream can never leak. */
export function toPublicProducts(rows: CatalogueRow[], photoUrls: Map<string, string>): PublicProduct[] {
  return rows.map((row) => ({
    short_name: String(row.short_name),
    name: String(row.name),
    price: Number(row.shelf_price) || 0,
    in_stock: row.in_stock === true,
    photo_url: row.photo_path ? photoUrls.get(row.photo_path) ?? null : null,
  }));
}
