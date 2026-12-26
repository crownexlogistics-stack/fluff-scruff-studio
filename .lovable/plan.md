# Shop: product sales at reception (version 1)

A new, self-contained section. Nothing that exists today (bookings, payments, staff, calendar, AI receptionist, backend functions, existing tables and their access rules) is changed. Everything below is added alongside.

## What each role gets

Admin (manager and director) at "Shop" in the admin menu, three tabs:

1. Products: list with name, cost price, shelf price, stock, low-stock threshold and a "Low stock" badge. Add, edit, archive (archived products disappear from the groomer screen, their history stays). "Add stock" button per product: quantity, date, optional note.
2. Sales: every sale, newest first, with product, quantity, price at the time, who sold it and when. Filter by product, groomer and month. "Correct" on each sale: undo it, or change the quantity, with a required note. The original quantity and who corrected it are kept.
3. Reports: pick a month. Units sold, revenue and profit per product, and the same per groomer, plus current stock. Totals at the top.

Groomer at "Shop" in the groomer menu, one phone-friendly screen:

- Product cards: name, shelf price, stock left, and one large "Sold" button. One tap records a sale of 1. A small "+ more" opens a quantity picker limited to the stock left.
- After a tap: a confirmation with the product and quantity, so a wrong tap is noticed at once.
- "My recent sales": their own last sales (product, quantity, price, time). Read-only. A wrong tap is fixed by the admin, so there is one clear correction trail.
- Out-of-stock products show "Out of stock" and the button is disabled.
- No cost price, no profit, no edit controls anywhere on this screen, and the backend does not send those to a groomer at all.

Volunteers, work placements and customers do not see the Shop.

## Existing files touched (3, plus 1 optional)

- `src/App.tsx`: one new line, the `/shop` route for groomer, manager, director.
- `src/components/AppSidebar.tsx`: one new "Shop" item in the admin menu.
- `src/components/GroomerLayout.tsx`: one new "Shop" item in the groomer menu.
- Optional, `src/config/rolePermissions.ts`: two new flags (`useShop`, `manageShop`) so the Shop follows the project's access list. Purely additive. Can be skipped if you want strictly menu and routing only.

Generated or housekeeping files that update by themselves or by convention: the database types file, one new migration file, the project notes.

All screens and logic live in new files: `src/pages/ShopPage.tsx`, `src/components/shop/*`, `src/lib/shop.ts` and its test.

## Technical details

### New tables (all with row-level security on, none readable when signed out)

`shop_products`
- id, name, shelf_price, low_stock_threshold, is_archived, created_at, updated_at
- No cost price here, so a groomer reading this table can never receive it.

`shop_product_costs`
- product_id (one row per product), cost_price, updated_at
- Kept separate because row-level security protects rows, not columns. This is what guarantees groomers cannot read cost.

`shop_restocks`
- id, product_id, quantity, restock_date, note, created_by, created_at
- The opening stock entered when a product is created is saved as the first restock.

`shop_sales`
- id, product_id, quantity, original_quantity, unit_price (shelf price at that moment), unit_cost (cost at that moment, so past profit does not change when a cost is edited later), sold_by_staff_id, sold_by_name (kept as text so history survives if a staff record is removed), sold_at, voided_at, corrected_by, corrected_at, correction_note
- Links to `staff` use "set empty on delete", so the Shop can never block removing a staff member.

There is no stock column anywhere. Stock is always worked out as restocks minus non-undone sales.

### Policies

| Table | Manager / Director | Groomer |
|---|---|---|
| shop_products | read, add, edit | read non-archived only |
| shop_product_costs | read, add, edit | nothing |
| shop_restocks | read, add | nothing |
| shop_sales | read | nothing directly (see functions) |

No delete policy on any table: products are archived, sales are undone with a note, so history is never lost. All policies are for signed-in users only and reuse the existing `has_role` check unchanged.

### New protected database functions

- `shop_stock_levels()`: product id and current stock. Staff only.
- `shop_record_sale(product, quantity)`: staff only. Locks the product, works out stock, refuses if quantity is above stock or the product is archived, copies the current shelf price and cost into the sale, and sets the seller from the signed-in account (reusing the existing `current_staff_id`). The seller, price and time cannot be supplied by the browser. The lock stops two people selling the last item at the same moment.
- `shop_my_recent_sales()`: the signed-in groomer's own sales, without the cost column.
- `shop_correct_sale(sale, new_quantity, note)`: manager/director only. Quantity 0 means undo. Refuses an increase above available stock and requires a note.

Sales are written only through these functions; no role has direct insert or update on `shop_sales`. That is what enforces "cannot sell more than stock" and "groomers cannot edit stock".

### Logic and tests

`src/lib/shop.ts` holds the money maths (revenue = quantity x price at sale, profit = quantity x (price at sale - cost at sale), low-stock check), with tests for: profit calculation, undone sales excluded, low-stock threshold. After building, I check as a groomer account that cost price is not returned by the backend and that overselling is refused, and as admin that an undone sale returns the stock.

## Risk to existing features

- Existing tables, policies and backend functions: none are altered. The migration only creates new objects, all prefixed `shop_`. I confirmed no table with that name exists today.
- The two menu files and the route file are shared by every staff page. The change is one added line in each; I check the admin and groomer menus still open every existing page afterwards.
- The database is shared by preview and the live site, so the new empty tables exist as soon as they are created. They are invisible until you publish the menu.
- Load: a handful of small reads per visit; negligible on the current backend size.
- Not connected to Finance: shop revenue will not appear in the Finance page, forecasts or groomer earnings in version 1. That keeps the existing money figures untouched, but it means shop income is reported only inside the Shop.
- Naming: the existing "Purchase Orders" page (salon supplies) stays separate from Shop restocks.

## Choices I made that you may want to change

- Manager and director both count as admin for the Shop, including cost and profit.
- Groomers cannot undo their own sale; only an admin can.
- Admins see the admin screens only and do not get a "Sold" button.

## Optional ideas (not in version 1)

- A stock adjustment entry for breakage, theft or a stocktake (today the only ways stock changes are restocks and sales).
- Low-stock email to the admin.
- Shop revenue shown as its own line in Finance.
- Commission for the groomer on products sold.
