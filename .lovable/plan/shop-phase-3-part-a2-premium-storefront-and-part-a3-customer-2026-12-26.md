# Shop Phase 3: Part A2 (premium storefront) and Part A3 (customer search insights)

Two parts, built, tested and published separately. I stop after A2 and wait for you. Parts B (homepage teaser) and C (menu link) stay on hold until you ask.

Unchanged throughout: the booking flow, every non-Shop table, every existing access rule, and every Phase 1 and 2 backend function. Cost price and stock numbers never leave the Shop.

## Departments for your 7 products

I suggest 3 departments now, so none looks empty:

| Department | Products today |
|---|---|
| Brushes and Combs | Metal Comb, Slicker Brush, Flea Comb |
| Dematting | Dematting Comb, Dematting Rake |
| Paw and Home | Paw Cup, Hair Roller |

"Coat Care" can be created ready for shampoos; it stays hidden from customers until it has a visible product. You choose the final names and which product goes where; I will not assign them for you.

---

## PART A2: storefront upgrade

### 1. The plan

Phone layout:

```text
+----------------------------------+
| [logo]                [Book Now] |
+----------------------------------+
|  Fluff & Scruff Salon Shop       |
|  Available in the salon only,    |
|  no delivery                     |
| [ Search combs, brushes...    ]  |
| (All 7)(Brushes 3)(Dematting 2)> |
| +-------------+ +-------------+  |
| |             | |             |  |
| |    photo    | |    photo    |  |
| |             | |             |  |
| | Slicker     | | Dematting   |  |
| | Brush       | | Rake        |  |
| | £5.49       | | £9.99       |  |
| | In stock    | | Out of stock|  |
| +-------------+ +-------------+  |
+----------------------------------+
```

- Hero strip: shop name and "Available in the salon only, no delivery", in the site's fonts and colours. Book Now stays the only orange button, in the top bar.
- Search box: large, directly under the hero, stays at the top while scrolling.
- Department bar: chips that scroll sideways on a phone; a left sidebar on desktop. "All" first, a product count on each, departments with no visible product hidden.
- Cards: same size everywhere, larger square photo, soft shadow, generous spacing, short name on up to two lines, large price, green "In stock" or a greyed photo with a red "Out of stock" label. 2 columns on a phone, 3 on a tablet, 4 on desktop.
- Product detail: tapping a card slides a panel up from the bottom on a phone (a centred window on desktop) with large photo, full name, price, In stock or Out of stock, description, "Available in the salon only, no delivery" and a "Book Now" button. The phone's back button closes it. No basket, no buying, no sign-in.
- Search: results appear as you type, with no waiting, because the search runs on the phone over the products already loaded. It looks at short name, name, keywords, department and description, ignores capitals and plurals ("combs" finds "comb") and forgives typos ("demating", "bruch").
- Never a dead end: with no match the page says "We don't have that exact item, here is what we have instead" and shows the closest products (same department or shared keywords); if nothing is close, the in-stock products.
- Loading: one request, grey placeholder cards while it loads, photos load only as they scroll into view.

Admin side:

- Product Add/Edit dialog gains a "Website details" block: Department (pick from list), Description (short), Keywords (comma separated).
- A "Manage departments" link beside the department list: add, rename, reorder and hide departments. A department in use cannot be deleted, only renamed or hidden.

What the public function sends per product: short name, name, description, keywords, department, price, in stock yes/no, one-hour photo link. Nothing else.

"Best sellers" as a fallback: I left it out, because it would send a hint of your sales figures to the public. In-stock products are used instead.

### 2. Files touched

Existing file from Phases 1 and 2, added lines only:

- `src/components/shop/ProductDialogs.tsx`, 4 lines:
  - `import { useWebsiteDetails, WebsiteDetailsFields } from "./WebsiteDetails";`
  - `const web = useWebsiteDetails(product);`
  - `<WebsiteDetailsFields {...web} />` (inside the form, above the buttons)
  - `await web.save(id);` (straight after the product is saved)

Part A's own files, changed (all created in Part A):

- `src/pages/SalonShopPage.tsx`, `src/components/shop/PublicProductCard.tsx`, `src/components/shop/publicShopData.ts`
- `supabase/functions/shop-catalogue/index.ts`, `supabase/functions/_shared/shopCatalogue.ts`, `src/lib/shopCatalogue.test.ts`

New files:

- `src/components/shop/WebsiteDetails.tsx`, `DepartmentsDialog.tsx`, `PublicDepartmentBar.tsx`, `PublicSearchBox.tsx`, `PublicProductDetail.tsx`
- `src/lib/shopSearch.ts` and `src/lib/shopSearch.test.ts` (the search rule and its tests)

No change to `src/App.tsx`, the menus, the homepage or `ProductsTab.tsx`.

Database (Shop only):

- New table `shop_departments` (name, order, hidden). Managers and directors manage it; groomers may read it; signed-out visitors get nothing.
- `shop_products` gains three optional fields: department, description, keywords. Existing products simply start with them empty.
- One new protected catalogue function for the public door (a second version beside Part A's, which stays untouched). Only the `shop-catalogue` backend function can call it.

### 3. How you test on a phone

1. As director: Shop -> Products -> Edit a product, choose a department, add a description and keywords, save. Reopen: values are kept.
2. Manage departments: add one, rename one; an empty one does not appear to customers.
3. Signed out, open `/salon-shop`: hero, search, chips with counts, two even cards per row.
4. Tap a chip: only that department shows. Tap "All": everything returns.
5. Tap a card: detail panel with description. Press the phone's back button: it closes and you are still on the shop.
6. Search "combs", then a typo such as "demating": results appear while typing.
7. Search "shampoo": you see "We don't have that exact item, here is what we have instead" with products underneath.
8. Take one product to 0 stock: greyed photo, red "Out of stock", no number anywhere.
9. Tap Book Now: the normal booking page opens.

I also check the public function's output field by field, and that signed-out visitors still cannot read any shop table.

### 4. Roll back

Restore the six Part A files and `ProductDialogs.tsx` from version history (or I do it) and redeploy `shop-catalogue`: the page returns to today's Part A look. The new table and three fields stay unused and harmless; Phases 1 and 2 are unaffected.

### 5. Risky or unclear

- Products with no department: shown under "All" only. With 7 products I recommend giving each one a department before publishing.
- Description and keywords are public; keywords are not displayed but anyone technical can read them, so write nothing private there.
- Groomers can read department, description and keywords (same as name and price today). Cost stays hidden.
- If Part A is already live: the public function gains fields but removes none, so the live page keeps working until you publish A2.
- Speed: search adds no network traffic. The response grows by a few lines of text per product. Photo links change every hour, so a returning visitor's phone downloads photos again (already true in Part A); photos are about 800 px and load lazily.
- Search is built for a small shop (up to a few hundred products), which is far beyond what a reception shelf will hold.

---

## PART A3: customer search insights

### 1. The plan

What is saved, per search: the text typed (cut at 60 characters), a cleaned-up version (lower case, tidied spaces, used for grouping), how many products matched, how many of those were in stock, the department chip selected if any, whether the visitor then opened a product, and the time.

What is never saved: IP address, user id, device fingerprint, cookies. Nothing is stored on the visitor's phone.

When a search is logged:

- Only when the visitor stops typing for about 1.5 seconds or presses search, never per keystroke.
- At least 2 characters and at least one letter; empty, symbol-only and repeated-character text is ignored.
- The same text is logged once per visit, and at most 20 searches per visit.
- Logging runs in the background; search results never wait for it.

Flood protection: because no IP or identity is stored, a limit per visitor is impossible. Instead there is one overall cap, about 60 logged searches a minute and 2,000 a day for the whole site. Above it, searches still work but are not saved. Trade-off for you to accept: there is no built-in limiter on the platform, so this is a simple home-made cap. It stops the table being flooded, but someone determined could still add junk entries up to the cap and make the lists noisier.

Access: signed-out visitors and groomers can never read the table. Entries are written only by a new backend function. Managers and directors read it, the same rule as cost prices.

New admin tab "Customer searches":

- Date filter: this week, this month, or custom dates.
- Top searches, with counts.
- Searches with ZERO matches: what customers want that you do not stock.
- Searches that matched only out-of-stock products.
- A small chart of searches per day, and the share that led to a product being opened.

Privacy line: advisable. I would add one small line at the bottom of the shop page: "We keep an anonymous note of what people search for, to help us choose what to stock. No personal details are saved." This is good practice, not legal advice.

### 2. Files touched

Existing file from Phase 1, 3 added lines:

- `src/pages/ShopPage.tsx`
  - `import { CustomerSearchesTab } from "@/components/shop/CustomerSearchesTab";`
  - `<TabsTrigger value="searches">Customer searches</TabsTrigger>`
  - `<TabsContent value="searches"><CustomerSearchesTab /></TabsContent>`

Part A/A2 own file: `src/pages/SalonShopPage.tsx` (the background logging call and the privacy line).

New files: `src/components/shop/CustomerSearchesTab.tsx`, `searchLogData.ts`, `supabase/functions/shop-search-log/index.ts`, `supabase/functions/_shared/shopSearchText.ts` with `src/lib/shopSearchText.test.ts`.

Database: new table `shop_search_log` (no public access, no insert rule for anyone signed in or out) and one new report function for managers and directors.

### 3. How you test on a phone

1. Signed out on `/salon-shop`: search "shampoo", wait two seconds; search "comb" and open a product.
2. As director: Shop -> Customer searches. "shampoo" is under zero matches, "comb" under top searches and counted as opened.
3. Type one word slowly letter by letter: it appears once, not once per letter.
4. Sign in as a groomer: no "Customer searches" tab.
5. Change the date filter: lists and chart follow it.

I also check that a signed-out visitor cannot read the table and that junk text is refused.

### 4. Roll back

Remove the 3 lines in `ShopPage.tsx` and the logging call in the shop page, and delete the `shop-search-log` function. The storefront keeps working exactly as in A2. The table can stay or be emptied on request.

### 5. Risky or unclear

- The first days will include your own and my test searches; I remove mine and can clear the table before launch.
- The backend function, like every web request, is reached from an address the platform handles; the function itself never reads or saves it.
- Entries are kept until you ask for a clean-up; no automatic deletion is planned. Say if you want a limit such as 12 months.
- Speed: one tiny background request per paused search; it cannot slow the page or the results.
- Typed text is free text: a visitor could type a name or phone number into the box. The 60 character cut limits it, and only managers and directors can see it.

## Technical details

- A2 migration: `shop_departments` (id, name unique, sort_order, is_hidden) with grants to authenticated and service_role, RLS (read: `shop_is_staff()`; insert/update: `shop_is_admin()`; no delete policy); `shop_products` add `department_id uuid references shop_departments`, `description text` (max 600), `keywords text` (max 300), index on department_id; `shop_public_catalogue_v2()` security definer, execute for service_role only, returning short_name, name, description, keywords, department, department_order, shelf_price, in_stock, photo_path for `show_on_website and not is_archived`.
- Website details are saved by direct update through the existing "Shop admins edit products" policy; `shop_save_product` is not changed.
- `shopSearch.ts`: normalise (lower case, strip accents and punctuation), light plural stemming, token match by prefix or edit distance (1 for 4 to 7 letters, 2 above), weighted short name > name > keywords > department > description; `closestProducts()` for the no-match state. No new library.
- Page state in the URL: `?q=`, `?dept=`, `?item=<slug of short name>`; no internal ids are exposed.
- A3: `shop_search_log` (id, searched_at, query, query_clean, match_count, in_stock_match_count, department, opened_product), index on searched_at. `shop-search-log` function validates with Zod, enforces the caps by counting recent rows, inserts with the service role and returns the row's random id, held only in page memory, to mark "opened a product" once. `shop_search_report(_from, _to)` security definer with `shop_is_admin()` check, aggregating in SQL. Chart uses recharts, already installed.
- Tests: search rules (plural, typo, ranking, never-empty fallback), public allow-list fields, search text cleaning and junk rejection.
