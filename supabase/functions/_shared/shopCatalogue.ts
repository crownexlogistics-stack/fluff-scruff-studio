// The only fields that may ever leave the Shop for the public website.
// Never cost, never stock counts, never internal ids or storage paths.

export type CatalogueRow = {
  short_name: string;
  name: string;
  description?: string | null;
  keywords?: string | null;
  department?: string | null;
  department_order?: number | null;
  shelf_price: number | string;
  in_stock: boolean;
  photo_path: string | null;
};

export type PublicProduct = {
  short_name: string;
  name: string;
  description: string;
  keywords: string;
  department: string | null;
  price: number;
  in_stock: boolean;
  photo_url: string | null;
};

/** Builds each public product from an allow-list, so an extra column upstream can never leak. */
export function toPublicProducts(rows: CatalogueRow[], photoUrls: Map<string, string>): PublicProduct[] {
  return rows.map((row) => ({
    short_name: String(row.short_name),
    name: String(row.name),
    description: row.description ? String(row.description) : "",
    keywords: row.keywords ? String(row.keywords) : "",
    department: row.department ? String(row.department) : null,
    price: Number(row.shelf_price) || 0,
    in_stock: row.in_stock === true,
    photo_url: row.photo_path ? photoUrls.get(row.photo_path) ?? null : null,
  }));
}

/** Department names that have at least one public product, in the owner's chosen order. */
export function publicDepartments(rows: CatalogueRow[]): string[] {
  const order = new Map<string, number>();
  for (const row of rows) {
    if (row.department && !order.has(row.department)) order.set(row.department, Number(row.department_order) || 0);
  }
  return [...order.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}
