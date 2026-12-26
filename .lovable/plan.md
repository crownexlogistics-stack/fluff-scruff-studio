# Shop: product sales at reception, in three phases

Each phase is approved, built and tested separately. I stop after each one. Every existing page, table, access rule and backend function stays unchanged in all three phases; the only edits to existing files are the single lines listed per phase.

## Phase 1: database, photo storage and the admin Shop

### What is built

Admin "Shop" page (manager and director), four tabs:

1. Products: add and edit name, short name, shelf price, cost price, opening stock, low-stock threshold, photo (upload, replace, remove). Archive instead of delete. Per product:
   - "Add stock": quantity, date, optional note (a delivery).
   - "Adjust stock": quantity up or down, with a required reason (breakage, stocktake, damaged, other plus free text). Refused if it would take stock below zero.
2. Stock history: every restock and adjustment per product, with date, amount, reason and who did it. Nothing here can be edited or deleted.
3. Sales: every sale with product, quantity, price at the time, groomer and time; filter by product, groomer and month; "Correct" (undo or change quantity, note required). Empty until Phase 2, except for test sales.
4. Reports: per month, units, revenue and profit per product and per groomer, current stock, totals.

So that you can test selling before groomers have it, the Products tab has a "Record a sale" action for admins (product, quantity, which groomer sold it).

### Files touched

- `src/App.tsx`: one new line, the `/shop` route for manager and director only.
- `src/components/AppSidebar.tsx`: one new "Shop" item in the admin menu.
- New files only otherwise: `src/pages/ShopPage.tsx`, `src/components/shop/*`, `src/lib/shop.ts` and its test.
- Updated by themselves or by convention: generated database types, one new migration file, project notes.

### How you test it (in the preview, before publishing)

1. Sign in as admin, open Shop, add a product with a photo, cost £4, price £12, opening stock 5.
2. Add stock of 3: stock shows 8. Adjust stock by -1 with reason "breakage": stock shows 7 and both entries appear in Stock history.
3. Try to adjust by -20: it is refused.
4. Record a sale of 2 for a groomer: stock 5, Sales shows it, Reports shows revenue £24 and profit £16 under that groomer.
5. Undo that sale with a note: stock back to 7, Reports back to zero.
6. Sign in as a groomer: no Shop in the menu, and opening `/shop` directly is refused.
7. Open Bookings, Finance and the calendar as usual to confirm nothing else changed.

I run the same checks myself first, plus one you cannot see on screen: signed in as a groomer and signed out, the backend returns no cost price and no shop data.

### How to roll it back

- Hide it: restore the two edited lines from version history. The Shop disappears from the menu; no other page is affected.
- Until you publish, the live site never shows it at all.
- Remove it completely: one clean-up step that deletes only the `shop_` tables, functions and the shop photo area. It needs your yes because it deletes the shop data. No existing table is involved.

Stop here until you approve Phase 2.

## Phase 2: groomer storefront and tap-to-sell

### What is built

The groomer screen exactly as already designed:

- Product grid, 2 columns on a phone, 3 on a tablet, 4 on a desktop; white rounded cards with soft shadows on the cream background, app fonts and colours.
- Card: square photo (paw placeholder if none), short name, price in large bold green, stock line ("4 in stock"; "Low: 1 left" in orange at 1 or 2; at 0 the price is replaced by "Out of stock" in red and the card cannot be sold).
- Tap a card: bottom panel with photo, name, price, "Stock: N", quantity dropdown 1 to N, large "Confirm sale". Stock updates at once with a short success message; "Only N left" if someone else sold it first.
- "My recent sales" link at the bottom, read-only.
- No cost, profit or edit controls.

### Files touched

- `src/components/GroomerLayout.tsx`: one new "Shop" item in the groomer menu.
- `src/App.tsx`: the Phase 1 `/shop` line gains "groomer" (no new line).
- New files: `src/components/shop/` storefront grid, product card, sell panel, recent sales.
- No database change: everything the storefront needs is created in Phase 1.

### How you test it

1. Sign in as a groomer on a phone: Shop shows the grid with prices, no cost anywhere.
2. Tap a product, confirm a sale of 1: stock drops, message shows, it appears in My recent sales.
3. Set a product to stock 2 and to stock 0 from the admin side: the card shows "Low: 2 left" in orange, then "Out of stock" in red and cannot be tapped.
4. As admin: the sale is in Sales and Reports under that groomer; undo it and the groomer's card stock goes back up.

### How to roll it back

Restore the groomer menu line and the route line from version history. Groomers lose the Shop; sales already recorded stay in the admin Sales tab. Phase 1 keeps working.

Stop here until you approve Phase 3.

## Phase 3: read-only public page on the website (planned, not built until you say)

### What is built

- A public page, proposed address `/salon-shop`, in the same storefront style: photo, name, price, and "In stock" or "Out of stock". Heading text: "Available in the salon only, no delivery".
- No buying, no basket, no sign-in, no link into the booking flow.
- A "Show on website" switch per product in the admin Products tab, off by default, so nothing appears publicly until you choose it.

### Files touched

- `src/App.tsx`: one new line for the public route.
- New files: the public page and one new backend function, `shop-catalogue`.
- Database: one added switch on `shop_products` (a Phase 1 table, not an existing one).
- A link from the website menu or homepage is not included, because that would edit an existing page. You can share the address directly, or tell me where you want the link.

### How you test it

1. Signed out, open `/salon-shop`: only products switched on appear, with photo, name, price and In stock / Out of stock.
2. Sell the last one of a product as a groomer: the public page changes to "Out of stock".
3. Make a test booking to confirm the booking flow is untouched.

I also check what the public function sends: only those fields, never cost or a stock number.

### How to roll it back

Restore the route line from version history and delete the `shop-catalogue` function. Phases 1 and 2 are unaffected.

## Technical details

### Tables (Phase 1; row-level security on, nothing readable when signed out)

- `shop_products`: name, short_name, shelf_price, low_stock_threshold, photo_path, is_archived. No cost. Phase 3 adds show_on_website (default off).
- `shop_product_costs`: product_id, cost_price. Manager and director only; separate because row-level security protects rows, not columns.
- `shop_restocks`: product_id, quantity, restock_date, note, created_by.
- `shop_stock_adjustments`: product_id, quantity_change (positive or negative), reason, note, created_by, created_at.
- `shop_sales`: product_id, quantity, original_quantity, unit_price and unit_cost copied at the moment of sale, sold_by_staff_id, sold_by_name, recorded_by, sold_at, voided_at, corrected_by, corrected_at, correction_note. Staff links are "set empty on delete", so the Shop never blocks removing a staff member.

Stock = restocks + adjustments - non-undone sales. No stock column exists.

### Policies

| Table | Manager / Director | Groomer | Signed out |
|---|---|---|---|
| shop_products | read, add, edit | read non-archived | nothing |
| shop_product_costs | read, add, edit | nothing | nothing |
| shop_restocks | read, add | nothing | nothing |
| shop_stock_adjustments | read | nothing | nothing |
| shop_sales | read | nothing directly | nothing |

No delete policy anywhere. All reuse the existing `has_role` check unchanged.

### Protected functions (Phase 1)

- `shop_storefront()`: id, names, price, photo path, stock for non-archived products. Staff only.
- `shop_record_sale(product, quantity, sold_by)`: locks the product, checks stock, copies price and cost. A groomer is always recorded as themselves; only an admin may name another seller.
- `shop_adjust_stock(product, change, reason, note)`: manager/director only, reason required, refused below zero.
- `shop_correct_sale(sale, new_quantity, note)`: manager/director only; 0 means undo.
- `shop_my_recent_sales()`: own sales without cost.

### Photos (Phase 1)

New private storage area `shop-products`: manager/director upload, replace, remove; signed-in staff view through short-lived links. Images are shrunk to about 800 px in the browser before upload. Rules apply to this storage area only.

### Public catalogue (Phase 3)

The `shop-catalogue` backend function is the only public door. It returns, for products switched on and not archived: short name, name, price, an in-stock yes/no and a one-hour photo link. No sign-in is needed and no database table is opened to the public; the photo area stays private.

### Tests

`src/lib/shop.test.ts`: profit maths, undone sales excluded, stock including adjustments, card state rule (3+, 1 to 2, 0). Phase 3 adds a test that the public output contains only the allowed fields.

## Risks and notes

- The database is shared by preview and the live site: the empty shop tables exist as soon as Phase 1 is built, but are invisible on the live site until you publish.
- The menu and route files are shared by every staff page; each change is one line and I re-check both menus after each phase.
- Groomer cards use the fixed rule (Low at 1 or 2); the per-product threshold drives the admin "Low stock" badge only.
- Shop revenue is not connected to Finance, forecasts or groomer earnings.
- Phase 3 shows your prices publicly, which is a change from "prices are not displayed in the salon"; the per-product switch keeps that under your control.
- Manager and director both count as admin for the Shop, including cost and profit. Volunteers and work placements do not see it.
