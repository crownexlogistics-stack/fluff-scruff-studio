# Shop Phase 3: customer-facing shop, in three separately approved parts

Phases 1 and 2 stay exactly as they are. Phase 3 is split into Part A, Part B and Part C. I build one part, test it, stop and report; you publish it, then tell me to start the next one. Mobile first throughout: designed for a phone screen, then scaled up.

Nothing in the booking flow, no existing table, access rule or backend function is changed. The only table that gains anything is `shop_products`, which belongs to the Shop itself.

## 1. The plan

### Part A: public shop page at /salon-shop

What visitors see (no sign-in):

```text
+--------------------------------+
| [logo]              [Book Now] |
+--------------------------------+
|  Our Salon Shop                |
|  Available in the salon only,  |
|  no delivery                   |
|                                |
| +------------+ +------------+  |
| |   photo    | |   photo    |  |
| | Dog Comb   | | Shampoo    |  |
| | £10.00     | | £8.50      |  |
| | In stock   | | Out of     |  |
| |  (green)   | | stock (red)|  |
| +------------+ +------------+  |
+--------------------------------+
```

- 2 columns on a phone, 3 on a tablet, 4 on a desktop. White rounded cards with soft shadow, square photo, short name, price, then "In stock" in green or "Out of stock" in red with the card slightly greyed. Same look as the groomer Shop, existing fonts and colours.
- Read-only: cards are not tappable. No basket, no buying, no sign-in, no stock numbers.
- Simple top bar of its own (logo linking home, and a "Book Now" button going to the existing booking page), so Book Now stays the main action.
- Fast loading: one small request, tidy grey placeholders while it loads, photos load only as they scroll into view (they are already shrunk to about 800 px at upload).
- If no product is switched on, the page shows a friendly "Our shop shelf is being stocked, please ask in the salon" message with a Book Now button, never a blank or broken page.
- Its own page title and description for search engines and link previews.

What you get in the admin Shop:

- A "Show on website" switch on each product in Shop -> Products, OFF by default. Only products switched ON and not archived are ever sent to the public page. Archiving a product hides it publicly straight away, whatever the switch says.

How it stays private:

- A new backend function `shop-catalogue` is the only public door. It sends, per product: short name, name, price, in stock yes/no, and a photo link that expires after one hour. Nothing else: no cost, no stock count, no internal ids, no sales.
- No table is opened to the public and the photo storage stays private.

### Part B: homepage teaser

- A small self-contained section placed after the Reviews and Instagram sections and before "About" (well below the hero, services and package deals).
- Shows 2 products side by side (photo, short name, price). The bottom half of the cards fades softly into the page background, with a clear "Visit our shop" button over the fade linking to /salon-shop. The line "Available in the salon only" sits under the heading.
- The button is styled as a secondary (outlined) button so the orange "Book Now" remains the primary call to action.
- Hides itself completely (no heading, no gap) unless at least 2 products are switched on AND in stock. It also stays hidden while loading or if the request fails, so visitors never see an empty or flickering teaser.
- It only asks for the products when the visitor scrolls near it, so the top of the homepage loads exactly as fast as today.

### Part C: "Shop" link in the hamburger menu

- One "Shop" link inside the homepage hamburger menu, placed after "Gift Vouchers". Not in the top bar, not next to Book Now.
- Shown only when at least 1 product is visible on the public page; otherwise the menu looks exactly as it does today.
- The check happens when the menu is opened, so it adds nothing to the page load.

## 2. Files touched

### Part A

Existing files, two added lines each, nothing removed or changed:

- `src/App.tsx`
  - `import SalonShopPage from "./pages/SalonShopPage";`
  - `<Route path="/salon-shop" element={<SalonShopPage />} />` (beside the other public pages)
- `src/components/shop/ProductsTab.tsx` (a Shop file from Phase 1)
  - `import { WebsiteSwitch } from "./WebsiteSwitch";`
  - `<WebsiteSwitch productId={p.id} />` in each product's row of buttons

New files:

- `src/pages/SalonShopPage.tsx` (the public page)
- `src/components/shop/PublicProductCard.tsx`
- `src/components/shop/publicShopData.ts` (the single request, shared later by Parts B and C)
- `src/components/shop/WebsiteSwitch.tsx` (the admin switch)
- `supabase/functions/shop-catalogue/index.ts` (the public door)
- `supabase/functions/_shared/shopCatalogue.ts` (the rule for which fields may leave) with a test in `src/lib/shopCatalogue.test.ts`

Database (Shop's own table only):

- `shop_products` gains one column: show on website, default OFF.
- One new protected database function that only the `shop-catalogue` backend function can call; it returns the switched-on, non-archived products with a yes/no for stock, using the same stock rule as the rest of the Shop.
- No existing policy or function is edited. The switch is saved through the admin edit rule that already exists from Phase 1.

### Part B

- `src/pages/CustomerHome.tsx`, two added lines:
  - `import { ShopTeaser } from "@/components/shop/ShopTeaser";`
  - `<ShopTeaser />` directly after `<InstagramFeed />`
- New file: `src/components/shop/ShopTeaser.tsx`. No backend change.

### Part C

- `src/pages/CustomerHome.tsx`, two added lines:
  - `import { ShopMenuLink } from "@/components/shop/ShopMenuLink";`
  - `<ShopMenuLink onNavigate={() => setMobileMenuOpen(false)} />` directly after the Gift Vouchers menu link
- New file: `src/components/shop/ShopMenuLink.tsx`. No backend change.

## 3. How you test each part on a phone

### Part A (in the preview, before publishing)

1. Signed out, open `/salon-shop`: you see the friendly "being stocked" message, because every switch is off.
2. As director, Shop -> Products: add a test product with a photo and stock, switch "Show on website" ON. Reload `/salon-shop` signed out: the card appears with photo, short name, price and green "In stock".
3. Sell or adjust its stock down to 0: the public card changes to red "Out of stock", with no number shown.
4. Switch it OFF, or archive it: it disappears from the public page.
5. Check the page in portrait: two cards per row, nothing cut off, nothing tappable except Book Now and the logo.
6. Tap Book Now and start a booking to confirm the booking flow is unchanged.

I will also check what the public function actually sends (only the five allowed fields), that signed-out visitors still cannot read any shop table, and remove my own test data afterwards.

### Part B

1. With 0 or 1 product switched on and in stock: scroll the homepage, there is no teaser and no empty gap.
2. With 2 or more switched on and in stock: the teaser appears after Instagram with two products fading out and "Visit our shop". Tap it: you land on `/salon-shop`.
3. Sell one down to 0 so fewer than 2 are in stock: the teaser disappears again.
4. Confirm the top of the homepage and "Book Now" look and behave exactly as before.

### Part C

1. With no product switched on: open the hamburger menu, there is no "Shop" link.
2. Switch one on: reopen the menu, "Shop" appears after Gift Vouchers and opens `/salon-shop`.
3. Confirm the top bar still shows only Book Now and the menu button.

## 4. How to roll back each part

- Part A: restore `src/App.tsx` and `ProductsTab.tsx` from version history (or I remove the two lines in each), and I delete the `shop-catalogue` function. The page address then shows "not found". The new column can stay (it is off everywhere and does nothing) or I remove it on request. Phases 1 and 2 are unaffected.
- Part B: remove the two added lines in `CustomerHome.tsx`. The homepage is exactly as it is today. Part A keeps working.
- Part C: remove the two added lines in `CustomerHome.tsx`. Parts A and B keep working.
- Without any code change at all: switching every product OFF empties the public page and automatically hides both the teaser and the menu link.

## 5. Risky or unclear

- Prices become public. Today prices are not displayed in the salon; anything you switch on shows its price to everyone. The per-product switch keeps this in your hands.
- The backend goes live before you publish. The preview and the live site share one database, so the new column and the `shop-catalogue` function exist as soon as Part A is built. They return nothing until a switch is turned on, and the live website has no page showing them until you publish.
- Test products in the preview are real products. If you switch a test product on after publishing, live visitors see it. I will tell you when my own test data is gone.
- The public function can be called by anyone, which is intended. It only ever returns what the page shows. Photo links work for one hour for anyone who has them, and only for switched-on products.
- `CustomerHome.tsx` is the homepage and also holds the menu. Parts B and C each add two lines there and both new pieces fail silently (they simply do not appear) if the shop request fails, so they cannot break the homepage. I re-check the hero, booking button and menu after each part.
- Which 2 products the teaser shows: there is no "featured" control in this plan. I would show the first two in-stock products in alphabetical order by short name. Tell me if you would rather choose them.
- Menu link rule: I read "products visible" as at least 1 product switched on, even if it is out of stock. The teaser uses the stricter rule you gave (2 switched on and in stock).
- The signed-in customer area (`/my-pets`) has a separate hamburger menu. This plan adds the Shop link to the homepage menu only; say if you want it there too (one more two-line edit).
- "In stock" is live but not instant: the public page refreshes its data when opened and at most every few minutes while open, so a visitor may see "In stock" briefly after the last one is sold.
- The page is not added to the sitemap in this plan, because that would edit another existing file. It can be added later if you want it found on Google.

## Technical details

- `shop-catalogue`: public backend function, GET/POST, no sign-in. Calls a new `shop_public_catalogue()` database function (execute granted to the service role only, revoked from public, anon and authenticated) returning short_name, name, shelf_price, in_stock (boolean from `shop_stock_of(id) > 0`), photo_path for rows where `show_on_website and not is_archived`, ordered by short_name. The function signs photo paths for 3600 s, drops photo_path, and maps through an allow-list in `_shared/shopCatalogue.ts` before responding. On any error it returns an empty list with status 200 so the page shows its empty state. No config change is expected; if this function needs a `verify_jwt = false` entry, it is added for this function only.
- Migration: `alter table public.shop_products add column show_on_website boolean not null default false;` plus the function above. Generated types update automatically.
- `WebsiteSwitch` reads `id, show_on_website` in one small query for all products and updates through the existing "Shop admins edit products" policy; it invalidates its own query only, so `shopData.ts` is not edited.
- `publicShopData.ts`: one react-query hook (`enabled` flag, 5 minute stale time) reused by the page, teaser (enabled by IntersectionObserver) and menu link (enabled on first menu open).
- Tests: allow-list output contains only the five fields; teaser rule (shown only with >= 2 in stock); menu rule (>= 1 visible).
