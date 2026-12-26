# Shop: product sales at reception (version 1, revised)

A new, self-contained section. Nothing that exists today (bookings, payments, staff, calendar, AI receptionist, backend functions, existing tables and their access rules) is changed. The data model and security approach from the first plan stay; the groomer screen is redesigned as a storefront and products gain a photo and a short name.

## 1. Screens

### Groomer: "Shop" (storefront)

Purpose: prices are not displayed in the salon, so the groomer opens Shop on their phone and reads the price straight off the card.

Layout
- Product grid: 2 columns on a phone, 3 on a tablet, 4 on a desktop.
- White cards on the app's cream background, soft shadow, rounded corners, generous spacing. Headings in Fredoka One, text in Nunito, brand orange only for accents. No other company's logo or branding.
- The page opens directly on the grid: no tabs, no table, nothing to tap before a price is visible.
- A search box appears at the top once there are more than 8 products.

Each card, top to bottom
- Square product photo filling the top of the card. With no photo: a tidy cream tile with a soft paw icon.
- Short name, up to two lines.
- Price in large bold green.
- Small stock line:
  - 3 or more: "4 in stock" in grey
  - 1 or 2: "Low: 1 left" in orange
  - 0: the price is replaced by "Out of stock" in red, the photo is dimmed, and the card cannot be tapped to sell

```text
+-------------+  +-------------+
|             |  |             |
|   [photo]   |  |   [photo]   |
|             |  |             |
| Slicker     |  | Oatmeal     |
| Brush       |  | Shampoo     |
| £12.00      |  | Out of stock|
| 4 in stock  |  |             |
+-------------+  +-------------+
```

Selling (the only action)
- Tap a card: a panel slides up from the bottom on a phone (a centred dialog on larger screens) with the photo, the product name, the price and "Stock: N".
- Quantity dropdown from 1 up to N, preset to 1.
- Large "Confirm sale" button. A sale always takes two taps, so a stray touch never records one.
- On confirm: the panel closes, the card's stock drops at once, and a short message shows, e.g. "Sold 1 x Slicker Brush".
- If someone else sold the last one a moment earlier, the sale is refused with "Only N left" and the card refreshes.

My recent sales
- A small link at the bottom of the page opens the groomer's own latest sales (product, quantity, price, time), read-only. A wrong tap is corrected by the admin.

Speed
- Products, prices and stock load in one request and stay on screen while refreshing in the background, and again whenever the phone returns to the page.
- Photos are shrunk when the admin uploads them, so the grid stays light on mobile data.

### Admin: "Shop" (three tabs)

1. Products: add and edit name, short name, shelf price, cost price, opening stock, low-stock threshold and a photo (upload, replace, remove). "Add stock" per product (quantity, date, note). Archive instead of delete. A "Preview as groomer" link shows the storefront exactly as groomers see it, without a sell action.
2. Sales: every sale with product, quantity, price at the time, groomer and time. Filter by product, groomer and month. "Correct": undo or change quantity, note required.
3. Reports: per month, units, revenue and profit per product and per groomer, current stock, totals.

## 2. Existing files touched

- `src/App.tsx`: one new line, the `/shop` route for groomer, manager, director.
- `src/components/AppSidebar.tsx`: one new "Shop" item in the admin menu.
- `src/components/GroomerLayout.tsx`: one new "Shop" item in the groomer menu.

That is all. The green, orange and red used on the cards already exist in the app's colour set, so the stylesheet is not edited. The access-list file is left alone. Files that update by themselves or by convention: the generated database types, one new migration file, project notes.

New files only: `src/pages/ShopPage.tsx`, `src/components/shop/*` (storefront grid, product card, sell panel, recent sales, admin tabs, photo upload), `src/lib/shop.ts` and its test.

## Technical details

### Tables (row-level security on, nothing readable when signed out)

- `shop_products`: name, short_name, shelf_price, low_stock_threshold, photo_path, is_archived. No cost.
- `shop_product_costs`: product_id, cost_price. Manager and director only. Separate table because row-level security protects rows, not columns.
- `shop_restocks`: product_id, quantity, restock_date, note, created_by. Opening stock is saved as the first restock.
- `shop_sales`: product_id, quantity, original_quantity, unit_price and unit_cost copied at the moment of sale, sold_by_staff_id, sold_by_name, sold_at, voided_at, corrected_by, corrected_at, correction_note. Staff links are "set empty on delete" so the Shop never blocks removing a staff member.

No stock column exists. Stock = restocks minus non-undone sales.

### Policies

| Table | Manager / Director | Groomer |
|---|---|---|
| shop_products | read, add, edit | read non-archived only |
| shop_product_costs | read, add, edit | nothing |
| shop_restocks | read, add | nothing |
| shop_sales | read | nothing directly |

No delete policy anywhere. All policies are for signed-in users and reuse the existing `has_role` check unchanged.

### Protected functions

- `shop_storefront()`: one call returning id, short name, name, price, photo path and stock for non-archived products. Staff only. This is the storefront's single request.
- `shop_record_sale(product, quantity)`: staff only. Locks the product, checks stock, refuses above stock or archived, copies price and cost, sets the seller from the signed-in account. Returns the new stock.
- `shop_my_recent_sales()`: the groomer's own sales without cost.
- `shop_correct_sale(sale, new_quantity, note)`: manager/director only; 0 means undo.

### Photos

- New private storage area `shop-products`. Manager and director can upload, replace and remove; signed-in staff can view; nobody signed out can. Photos are shown through short-lived signed links, created in one batch for the whole grid.
- Upload shrinks the image in the browser to about 800 px wide before sending.
- The access rules are added for this storage area only and do not alter rules for existing storage areas.

### Tests and checks

Tests in `src/lib/shop.test.ts`: profit maths, undone sales excluded, the card state rule (3+ normal, 1 to 2 low, 0 out of stock). After building I check, signed in as a groomer: no cost returned by the backend, overselling refused, stock drops after a sale; as admin: undo returns the stock, photo upload shows on the card; and the grid at phone, tablet and desktop widths.

## 3. Risky or unclear in this design

Needs your decision
- Low-stock rule: your card rule is fixed ("Low" at 1 or 2), while the first plan had a low-stock threshold per product. Plan as written: the groomer card always uses 1 or 2; the per-product threshold only drives the "Low stock" badge and reorder list on the admin side.
- "Stock: N" in the sell panel is the system's count. If the shelf does not match (breakage, a sale nobody recorded), version 1 has no way for a groomer to flag it and no admin stock adjustment other than a restock. See optional ideas.
- Customers may look at the groomer's phone. The storefront shows only name, price and stock, so that is safe; "My recent sales" shows no customer details either.

Risks
- Photos: this is the one place the Shop adds something outside its own tables, a new storage area with its own access rules. It is isolated from the existing photo areas, but it is new surface compared with the first plan.
- Odd-shaped photos are cropped to a square on the card. Product shots on a plain background look best; I show the full photo in the sell panel.
- Two groomers selling the last item at the same moment: the second is refused by the backend and sees "Only N left". Stock on a phone left open can be a minute stale until it refreshes, but a sale can never exceed real stock.
- The menu and route files are shared by every staff page; the change is one added line each and I re-check both menus afterwards.
- The database is shared by preview and the live site: the new empty tables exist as soon as they are created, but stay invisible until you publish.
- Shop revenue is not connected to Finance, forecasts or groomer earnings in version 1.
- Existing tables, policies and backend functions: none altered. No table named `shop_*` exists today.

## Choices I made that you may want to change

- Manager and director both count as admin for the Shop, including cost and profit.
- Groomers cannot undo their own sale; only an admin can.
- Admins get the storefront as a preview only, without selling.
- Volunteers and work placements do not see the Shop.

## Optional ideas (not in version 1)

- Stock adjustment for breakage, theft or a stocktake, and a "stock looks wrong" button for groomers.
- Low-stock email to the admin.
- Shop revenue as its own line in Finance.
- Commission for the groomer on products sold.
- Product categories (brushes, shampoo) as filter chips once the range grows.
