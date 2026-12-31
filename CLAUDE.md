# CLAUDE.md — Clothing Store

## 1. What this project is

A single Next.js app: a customer-facing storefront (catalog, cart, address-based checkout — no
payment processing) and an admin dashboard (product, inventory, and order management), sharing one
PostgreSQL database via Prisma. There is currently no mobile app and no payment integration — orders
are placed with a shipping address and enter the fulfillment queue directly.

## 2. Architecture principles

- **Business logic lives in `src/server/actions` only.** Cart totals, order creation, inventory
  decrement, and order-status transitions belong here — never inline in a page, component, or route
  handler.
- **Validation shapes live in `src/lib/validators` only.** Add or edit a Zod schema there first, then
  wire it into the Prisma model and the relevant server action. Don't redefine shapes inline.
- **No direct Prisma calls from client components.** Client components call server actions; server
  components may read via Prisma directly for simple page data fetches.
- **The admin section (`src/app/admin`) is gated by `requireAdmin()`** in every layout/page that
  needs it — never assume a route is protected just because it's under `/admin`; the check must be
  explicit in code.
- **Orders have no payment status.** The `Order` model tracks fulfillment status only (see enum
  below). Do not add payment fields unless we explicitly decide to add payment processing later.
- **Order shipping address is snapshotted as inline fields on `Order`** (not a separate address
  table) — there's no billing address and no reuse case, so a dedicated snapshot model would just be
  an extra join. Decided in Phase 1; revisit only if a real reuse case shows up.

## 3. Coding guidelines

- **TypeScript strict mode is mandatory** (`strict: true`). No `any`, no `@ts-ignore` — use
  `unknown` and narrow, or stop and ask.
- **All form/server-action input is parsed through a Zod schema before use.** Never trust
  `FormData` or a client payload directly.
- **Styling is Tailwind utility classes** (plus shadcn/ui components) — no new CSS files, no inline
  `style={{}}` except for runtime-computed values.
- **Prefer Server Components for data display; use Client Components only where interactivity is
  required** (forms, filters, cart controls), and keep them as small/leaf as possible.
- **Money is stored and computed as integer cents**, formatted for display only at the UI edge.
- **Order status enum:** `pending → processing → shipped → delivered`, plus `cancelled`. Only valid
  forward transitions (or a transition to `cancelled` from `pending`/`processing`) are allowed —
  enforce this in the server action, not just in the UI. See `ORDER_STATUS_TRANSITIONS` in
  `src/lib/validators/order.ts`.
- **Server actions never trust client-supplied prices, stock, or ownership.** Re-read the
  authoritative row from the database inside the action (see the Data Security guidance linked from
  `node_modules/next/dist/docs/01-app/02-guides/server-actions.md`), and derive identity from the
  session, not from request payload fields.
- **Commit messages follow Conventional Commits** (`feat:`, `fix:`, `chore:`, `refactor:`, `test:`).
- **This Next.js install may be ahead of your training data.** Before writing App Router code
  (layouts, route handlers, server actions, caching/revalidation), skim the bundled docs at
  `node_modules/next/dist/docs/01-app/` — `next dev`/`next build` regenerate a warning in
  `AGENTS.md` about this for the same reason.

## 4. Standard commands

| Purpose | Command |
|---|---|
| Install dependencies | `npm install` |
| Run dev server | `npm run dev` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Unit tests | `npm run test` |
| E2E tests | `npm run test:e2e` |
| Build | `npm run build` |
| Run all checks (use before finishing any task) | `npm run lint && npm run typecheck && npm run test && npm run build` |
| Create a DB migration | `npx prisma migrate dev --name <description>` |
| Open Prisma Studio | `npx prisma studio` |
| Seed the database | `npm run db:seed` |

**Before declaring any task complete, run the full check command above and confirm it passes.** If it
fails, fix the failure rather than describing it as pre-existing.

## 5. Workflow rules

- **Never work directly on `main`.** Branch as `feat/<short-description>`, `fix/<...>`, or
  `chore/<...>`.
- **One logical change per branch/PR.**
- **Any new server action or order-status transition needs a test** before it's considered done.
- **Don't merge if the full check command fails.**
- **Migrations are additive by default** — avoid destructive column drops/renames without a
  two-step migration (add → backfill → remove in a later PR).
- **The store is going live soon (launch expected late Dec 2026), and Vercel auto-deploys every
  push to `main`.** Treat production as live already. So for any change that includes a new
  migration, `npx prisma migrate deploy` must be run against production from the developer's Mac
  **before** merging to `main` (this sandbox can't reach the production database; see section 6). Merging first puts code live
  that expects columns/tables that don't exist yet. This ordering is only safe because migrations
  are additive (previous rule): the currently-live code simply ignores the new columns/tables.
  When handing off a branch with a migration, say explicitly that `migrate deploy` has to run
  before the merge.
- **Store content isn't a code change.** Products, brands, categories, discount codes, hero banners
  and stock are managed by the store owner through `/admin`. Don't hardcode or script catalog/content
  changes that the admin UI can already make; if a content request can't be done there, the fix is
  usually extending the admin UI.
- **Production data needs a backup before risky changes.** The production Supabase project is on the
  Free plan, which has very limited backup access. Before a migration that rewrites or backfills
  existing rows, have a fresh backup downloaded (Supabase dashboard → Database → Backups, or
  `pg_dump` against the Session pooler from the developer's Mac). Upgrading the store owner's org to
  Pro gives daily backups.
- **Secrets never get committed.** Real values go in `.env` (gitignored); add a placeholder to
  `.env.example` for anything new.
- **When a decision has a real tradeoff** (schema design, how strict an inventory check should be,
  etc.), stop and ask rather than guessing.

## 6. Local dev environment notes

- **Database:** a local Postgres instance (not Supabase-hosted) is used for local dev, per
  `DATABASE_URL`/`DIRECT_URL` in `.env`. Swapping in real Supabase Postgres credentials later needs
  no code changes beyond updating `.env`.
- **Auth/Storage:** `.env` currently holds placeholder Supabase project values
  (`NEXT_PUBLIC_SUPABASE_URL` etc.) — sign-in/sign-up will not work end-to-end until real Supabase
  project credentials are added. The `User.supabaseId` field is how an app `User` row links to a real
  Supabase Auth identity; the seeded admin user uses a placeholder value until then (see
  `prisma/seed.ts`).
- **Prisma 7 requires a driver adapter — there's no more standalone `new PrismaClient()`.**
  Connection config is split: `prisma.config.ts` (`datasource.url`, from `DIRECT_URL`) is what
  `prisma migrate`/`generate` use; `src/server/db.ts` and `prisma/seed.ts` each construct their own
  `PrismaPg` adapter from `DATABASE_URL` for runtime queries. `directUrl`/`url` in `schema.prisma`'s
  `datasource` block are no longer valid — Prisma will refuse to generate if they're present. If you
  add a second place that instantiates `PrismaClient`, it needs the same adapter pattern.
- **Prisma engines:** `prisma generate`/`migrate`/`db seed` download engine binaries from
  `binaries.prisma.sh` on first use — a different host than the npm registry, so it can be blocked
  independently by a network egress allowlist even when the registry itself works.
- **Playwright:** this sandbox has Chromium pre-installed at `/opt/pw-browsers/chromium`, which may
  not match the browser build `@playwright/test` wants to download from `cdn.playwright.dev` (also
  usually blocked). `playwright.config.ts` points `executablePath` at the pre-installed binary
  instead of downloading — don't run `playwright install` here.
- **`notFound()` returns HTTP 200, not 404, on routes with a `loading.tsx`.** In this Next.js
  version, `loading.tsx` wraps the route in a Suspense boundary, so the response has already started
  streaming as a 200 by the time an async page component's `notFound()` call resolves — the status
  can't change after that. Next.js still renders the custom `not-found.tsx` UI and injects
  `<meta name="robots" content="noindex">`, so it's a correct "soft 404" for SEO purposes, just not a
  literal 404 status. `/collections/[handle]` and `/products/[slug]` both hit this. A real 404 status
  would mean checking existence in `proxy` (this version's renamed middleware) before the response
  streams — out of scope for Phase 2; worth a look in Phase 5 if strict 404 status codes matter.
- **`ProductImage` model added in Phase 2** — Phase 1's schema had no image field at all, which
  Phase 2's gallery/grid work surfaced. Seed data points at local placeholder SVGs under
  `public/products/`; swap for real Supabase Storage URLs (the `remotePatterns` config in
  `next.config.ts` is already set up for that) whenever real product photography exists.
- **This sandbox cannot reach the real Supabase Postgres database at all.** Its network egress is
  proxied and allowlists only specific hosts over HTTPS (npm registry, GitHub, a few others) — raw
  Postgres wire protocol (ports 5432/6543) is blocked to *any* host, not just Supabase-specific ones
  (confirmed: `/dev/tcp` to an unrelated host on port 5432 also fails), and arbitrary non-allowlisted
  HTTPS hosts get a 403 from the egress proxy too. So `prisma migrate deploy`/`db seed` against the
  real project has to be run from the user's own machine (their actual Terminal app — not
  `device_bash`, which is intentionally network-isolated and can't do it either). Local dev/testing in
  *this* sandbox keeps using local Postgres (`clothing_store`/`clothing_store_dev`) and placeholder
  Supabase env values — `.env` here is deliberately left on local placeholders even though the real
  project exists, so `npm run test`/`npm run dev` here keep working. The real Supabase credentials
  were handed directly to the user (not committed anywhere — `.env` is gitignored) for them to run
  against on their own machine.
- **The production Supabase project lives in the store owner's own Supabase organization (Free
  plan), not the developer's.** It was transferred there in Dec 2026 after Supabase paused it: the
  developer's account had hit the Free plan's limit of 2 active projects, which counts every
  organization where an account is Owner or Administrator. Things worth knowing from that move:
  - **The developer's role in the store owner's organization is Developer, deliberately.** As Owner
    or Administrator, the project would count against the developer's own 2-project limit again and
    resuming it would be blocked. The flip side: a Developer can't resume a paused project (the
    button is disabled), so if it pauses again (Free projects pause after ~1 week with no activity),
    **the store owner has to click Resume from their account.** Upgrading their org to Pro removes
    auto-pausing entirely.
  - **Supabase refuses to transfer a project that has its GitHub integration connected.** The
    project's Supabase↔GitHub connection (Supabase branching) was deleted to allow the transfer and
    not reconnected. Nothing depends on it: Vercel deploys from GitHub on its own, and migrations
    are applied manually with `prisma migrate deploy`. The GitHub repo and Vercel project stay on the
    developer's own accounts.
  - **A transfer keeps the project URL, API keys, data, auth users and storage bucket**, so app env
    values didn't change because of it. The **database password was reset** during the same session
    (the saved one no longer authenticated), which did require updating Vercel.
  - **Vercel's `DATABASE_URL`/`DIRECT_URL` are marked Sensitive, so their values can't be read back
    in the Vercel UI**, only overwritten. Get fresh strings from Supabase → Connect instead:
    `DATABASE_URL` = **Transaction pooler** (port 6543, used by the running app), `DIRECT_URL` =
    **Session pooler** (port 5432, used by Prisma migrations). After editing either one in Vercel,
    **redeploy**: env changes only apply to new deployments.
  - **Running Prisma against production from the developer's Mac**: a fresh clone needs `.env` with
    at least `DIRECT_URL` before `npm install` succeeds, because the `postinstall` `prisma generate`
    resolves it from `prisma.config.ts`. Both values can be the Session pooler string. Without
    `?sslmode=require&connect_timeout=30` appended to `DIRECT_URL`, `prisma migrate status` failed
    with `P1001: Can't reach database server` even though a raw `nc` to the pooler on port 5432
    succeeded. Passwords with `@ # / : ? % &` must be percent-encoded in the URL.
  - **As of the transfer, all 19 migrations in `prisma/migrations` are applied to production**
    (`prisma migrate status` → "Database schema is up to date"). The "still needs `migrate deploy`"
    reminders in the phase notes below are resolved up to `20260828211529_add_cost_tracking`.
  - **Vercel's Hobby plan is non-commercial only.** A live store taking real orders should be on
    Vercel Pro, either on the developer's team or the store owner's own account. Still undecided.
- **Staging** is the Supabase project "Leo Fashion Staging" (`jgdayffnotntwwunthow`, eu-west-1) in
  the store owner's org, with all migrations, seed data, the test admin `admin@clothing-store.test`
  and a public `product-images` bucket. Vercel's database/Supabase variables are split: the
  **Production** entries point at the live project (`mwofxiudwsbagaiaazop`), the **Preview** entries
  at staging, so a PR's preview link only changes staging. `RESEND_API_KEY`/`EMAIL_FROM` are
  Production-only, so previews skip emails. The two `NEXT_PUBLIC_SUPABASE_*` variables are **Config**
  (not Sensitive): Vercel refuses a public prefix on a secret and can't convert a saved secret, so
  changing one means delete + re-add. Run Prisma against staging from the developer's Mac with
  `.env.staging` (gitignored): `npx dotenv-cli -e .env.staging -- npx prisma migrate deploy`.
  A migration should go to staging before production.
- **Guard against wiping the live store** (`src/lib/dbGuard.ts`): the seed script, the test suite and
  the Prisma commands that can drop data (`migrate dev`, `migrate reset`, `db push`, `db seed`, checked
  in `prisma.config.ts`) refuse to run when `DATABASE_URL`/`DIRECT_URL` contain the live project id.
  The tests go further and only run against local Postgres (`ALLOW_REMOTE_TEST_DB=1` allows staging).
  `migrate deploy`/`migrate status` stay allowed. Added after the test suite once ran against
  production and left `TEST…` discount codes in the real store.
- **Backups: `npm run db:backup`** (`scripts/backup-db.ts`, from the developer's Mac, needs
  `brew install libpq`). Reads `DIRECT_URL` from `.env` (or `--env <file>`), writes
  `~/LeoFashionBackups/leo-fashion-<live|staging>-<date>.dump` (the `public` schema: all store data)
  plus `…-logins.dump` (`auth.users`/`auth.identities`), and checks the file reads back. Intended
  weekly while production is on the Supabase Free plan. Restore only into an empty database:
  `pg_restore --no-owner --no-privileges -d "<Session pooler>" <file>.dump`; its one
  `schema "public" already exists` error is harmless. A test restore into local Postgres matched
  the source's row counts and the receipt-number sequence.
- **Pre-launch checklist (not done yet, Dec 2026):**
  - ~~Staging~~ **Done (Dec 2026)**, see "Staging" below.
  - **Delete every non-admin user from production**, keeping only `role = admin` accounts. This has
    to happen in two places: the app's `User` rows *and* their Supabase Auth identities
    (`auth.users`, via the admin API). Removing only one leaves the email unusable for a real
    sign-up or leaves an orphaned login. Relations to watch: `Order.userId` is `ON DELETE
    RESTRICT`, so a user's (test) orders must be deleted first. `Address`, `Cart` and
    `WishlistItem` cascade, and `AuditLog.actorUserId` has no `onDelete` (Restrict), which is fine
    since only admins write audit logs and admins are kept. Pre-launch orders are all test orders,
    including any placed by admins, so clearing orders entirely is probably right: confirm with
    the store owner first, and take a backup before running it.
  - Vercel Pro (see above), custom domain, and a verified Resend sending domain (`EMAIL_FROM`) so
    order emails reach real customers.

## 7. Current phase

_(Update as the project progresses.)_

Current phase: **Phase 3 — Cart & Address-Based Checkout (No Payment) — complete.** Cart page with
quantity/remove controls, email/password auth (sign up, sign in, sign out), checkout with saved or
new shipping address, an inventory-safe `placeOrder` server action, order confirmation, and account
order history are all in place; full check command passes, including a real concurrency test for
`placeOrder`. Decisions made along the way, worth knowing about:

- **Auth wasn't built in Phase 1 beyond the `auth.ts` helpers** — Phase 1's prompt only asked for
  session/`requireAdmin()` plumbing, not UI. Since `Order.userId` is required (a Phase 1 decision —
  see section 2), checkout can't work without real sign-up/sign-in, so `/login` and `/signup` pages
  and `src/server/actions/auth.ts` were built now as a Phase 3 prerequisite.
- **Sign-up auto-confirms the email** via the Supabase admin API (`admin.createUser({ email_confirm:
  true })`, using the service role key in `createSupabaseAdminClient()`) instead of Supabase's default
  confirmation-email flow — there's no transactional email set up, and requiring a click-through
  wasn't worth the friction yet. Revisit if real email verification becomes a requirement.
- **`placeOrder` ignores the price/quantity numbers in its own input** beyond using them to fail fast
  on an empty cart at the validation layer. The actual order is built from the caller's *live* cart,
  re-read from the database inside the transaction — a deliberately stronger reading of "never trust
  client payload" than the schema alone implies. See the comment in `src/server/actions/order.ts`.
- **Stock safety uses a conditional `updateMany` per line** (`WHERE inventoryQuantity >= quantity`)
  rather than read-then-write, so two concurrent checkouts racing for the same low-stock variant can't
  oversell — Postgres re-evaluates that `WHERE` against the latest committed row, so at most one
  succeeds. Covered by a real concurrency test in `src/server/actions/order.test.ts` (two users, one
  unit of stock, asserts exactly one order and zero negative inventory).
- **A "new address" entered at checkout is also saved to the user's address book** (`Address` table),
  since there's no separate account/address-management UI yet — without this, "select a saved
  address" would never have anything to select on a second order. Revisit if/when a dedicated address
  book page gets built.
- **The seeded admin user (`admin@clothing-store.test`) still has a placeholder `supabaseId`** — it
  was seeded before real Supabase Auth existed, so it can't actually sign in yet. Fixing this is
  Phase 4 work (giving it a real Supabase Auth identity, e.g. via the same admin-create-user approach
  sign-up uses), not done here since Phase 3 didn't need admin login.
- **Real Supabase Postgres migration/seed had to run from the user's own machine, not this sandbox**
  — see section 6's new entry below.

Next: Phase 4 — Admin Dashboard (Products, Inventory, Orders).

Current phase: **Phase 4 — Admin Dashboard (Products, Inventory, Orders) — complete.** Admin section
at `src/app/admin`, every layout/page gated by `requireAdmin()`. Products: list, create (with initial
variants), edit, archive. Variants: add/edit/remove via their own server actions rather than through
`updateProduct` — see the note below. Real image upload to Supabase Storage. Inventory: all variants
in one table, a configurable low-stock highlight, and manual stock adjustment with a required reason.
Orders: filterable list, detail view, status transitions enforced server-side (not just hidden in the
UI) with an optional tracking number once shipped. An `AuditLog` table records every admin mutation.
Full check command passes, including tests that `requireAdmin()` actually redirects non-admins (not
just that it's *called*) and that invalid order-status transitions are rejected even when
`updateOrderStatus` is called directly with a skip-ahead status. Decisions worth knowing about:

- **Variant edits after product creation go through dedicated actions** (`addProductVariant`,
  `updateProductVariant`, `removeProductVariant` in `src/server/actions/admin/products.ts`), not
  through `updateProduct` with a resent variants array. Reconciling "here's the full variant list
  now" against what's in the database (matching by SKU? by position?) was a real modeling question
  with no clean answer, so it seemed better to sidestep it — each variant has a stable id once it
  exists, so per-variant actions are simpler and less error-prone than array-diffing. `updateProduct`
  still accepts the schema's `variants` field (for backward compatibility with `productUpdateSchema`)
  but ignores it.
- **Stock (`inventoryQuantity`) is only ever changed through Inventory's `adjustInventory`**, never
  through the product/variant edit form — the edit form shows current stock as read-only with a link
  over to Inventory. This keeps every stock change going through one path that requires a reason and
  writes an audit log entry, rather than two paths where only one asks why.
- **Real product images require a Supabase Storage bucket named `product-images`, set to public** —
  this app can't create that bucket for itself (no admin API call for it from inside a server action
  in a reasonable way), so it has to be created once by hand: Supabase dashboard → Storage → New
  bucket → name `product-images` → toggle Public on. Until that bucket exists, image upload will fail
  with a clear error from `src/server/storage.ts`; the rest of the admin dashboard doesn't depend on
  it.
- **Server Actions default to a 1MB request body limit**, which a real product photo blows past well
  before hitting `uploadProductImage`'s own 5MB check — `next.config.ts` raises this to 6MB via
  `experimental.serverActions.bodySizeLimit`. If image uploads ever need to go bigger, raise both
  numbers together, not just one.
- **The seeded admin account's Supabase Auth identity gets fixed by a one-off script**
  (`prisma/fix-admin-auth.ts`), not by re-running the seed script — the seed script wipes all data
  (see its own comments), which would destroy any real orders/accounts created since Phase 3 went
  live. Run `npx tsx prisma/fix-admin-auth.ts [password]` from a machine with real Supabase network
  access (not this sandbox — see section 6).
- **Low-stock threshold is a URL param (`?threshold=`), not a stored setting** — "configurable"
  didn't need a database column and a settings page; a query param editable from the Inventory page
  is simpler and just as real a configuration point.
- **No dedicated AuditLog *viewer* page** — the spec asked to log admin mutations, not to build a UI
  for browsing them. The table exists and every admin action writes to it; a viewer is easy to add
  later (Prisma Studio already works for ad hoc inspection in the meantime).

Current phase: **Homepage merchandising + multi-brand marketplace + mobile responsiveness —
complete.** Requested outside the Phase 1–5 roadmap: a homepage hero carousel, a category section, a
brand section, and a full mobile-responsiveness pass. Answering two open design questions up front
changed the scope: Leo Fashion is a **multi-brand marketplace** (not a single in-house label), and the
hero carousel is **collection-driven** (one slide per collection, using that collection's oldest active
product's primary image). Full check command passes. Decisions worth knowing about:

- **A real `Brand` model was added**, related to `Product` via a nullable `brandId` (`ON DELETE SET
  NULL`) — nullable at the database level so the migration is safe against existing rows, but
  **required** at the Zod layer (`productSchema.brandId`) for every product created from here on.
  Existing pre-Brand products get assigned a brand by a one-off, non-destructive script —
  `prisma/backfill-brands.ts` — matched by product title against the same brand list `seed.ts` uses,
  falling back to the house brand ("Leo Fashion") for anything unrecognized. Run it the same way as
  `fix-admin-auth.ts`: `npx tsx prisma/backfill-brands.ts` from a machine with real Supabase network
  access (not this sandbox — see section 6). It's idempotent (brands are upserted by slug).
- **Minimal admin brand management was built as a side effect, not a separate ask** — `brandId`
  becoming required on `productSchema` meant `NewProductForm`/`EditProductForm` needed a brand to
  submit, which meant admins needed a way to create one. `/admin/brands` (list + create only, no
  edit/delete yet) and `createBrand` in `src/server/actions/admin/brands.ts` exist for that reason.
  Extend this the same way products/variants were extended in Phase 4 if brand editing is ever needed.
- **The storefront gained `/brands` (grid) and `/brands/[slug]` (filtered product listing, same
  filter/sort pattern as `/collections/[handle]`)**, plus brand name/link on `ProductCard` and the
  product detail page. `ProductCardData`/`ProductDetailData` (`src/types/product.ts`) now both include
  `brand`, so any new query building one of those shapes must add `brand: true` to its `include` or it
  won't typecheck.
- **The hero carousel and the "shop by category" tiles share one representative image per
  collection** — the oldest active product in that collection, ordered by `createdAt`, image at
  `position: 0`. There's no "featured image" field on `Collection`; this was simpler than adding one
  and works fine as long as every collection has at least one active product. If a collection is ever
  emptied out, its hero slide/category tile is skipped (filtered out), not shown broken.
- **`HeroCarousel` (`src/components/storefront/HeroCarousel.tsx`) is a small hand-rolled client
  component** (transform-based slide track, auto-advance every 6s, pauses on hover/focus, arrow + dot
  controls) rather than a carousel library — with ~3 slides (one per collection) a dependency wasn't
  worth it. If the slide count grows a lot, revisit.
- **Mobile nav is a separate `MobileNav` client component**, not a responsive rework of the existing
  `nav` — the desktop header's inline link list is hidden below `sm` and swapped for a hamburger
  button + slide-down panel (`src/components/storefront/MobileNav.tsx`); the Cart link stays visible
  at all screen sizes since it's the single most-used link. Admin (`src/app/admin`) was **not** put
  through a mobile pass — it's an internal dashboard tool, out of scope for "mobile responsiveness" as
  the user meant it (the storefront).
- **Placeholder brand-logo SVGs live at `public/brands/*.svg`**, generated the same way the
  placeholder product-photo SVGs under `public/products/` were — swap for real logos whenever they
  exist, same as product photography. One of these (`harbor-co.svg`, for "Harbor & Co.") originally had
  a literal unescaped `&` in its `<text>` content, which is invalid XML and made the image fail to
  render (blank/broken image icon) — fixed by using `&amp;`. Worth remembering if more placeholder SVGs
  ever get hand-written with brand/product names containing `&`, quotes, or angle brackets.
- **Fixed a real pre-existing bug in `prisma/seed.ts` while re-seeding to test brands**:
  `db.user.deleteMany()` was failing with a `P2003` foreign key violation on `AuditLog.actorUserId`
  (no `onDelete` was specified on that relation, so it defaults to `Restrict`) once Phase 4 admin
  testing had left real `AuditLog` rows referencing the seeded admin user. Fixed by adding
  `await db.auditLog.deleteMany();` as the very first statement in the wipe sequence. This bug existed
  since Phase 4's `AuditLog` model was added but went unnoticed because the seed script hadn't been
  re-run since — worth remembering next time a new model with a required FK to `User` gets added: the
  wipe sequence needs a line for it too.

Next: Phase 5 — Testing, Performance, & Deployment (or Arabic/bilingual localization, per the earlier
open decision — see git history / conversation for which one comes first).

Current phase: **Brand management + catalog cleanup tooling — complete.** Requested outside the
Phase 1–5 roadmap, following up on the multi-brand marketplace work: brand editing was missing
(`/admin/brands` only supported list + create), and there was no way to remove dummy/placeholder
catalog rows short of Prisma Studio. Full check command passes. Decisions worth knowing about:

- **`updateBrand`/`deleteBrand` added to `src/server/actions/admin/brands.ts`**, using the
  `brandUpdateSchema` that already existed in `src/lib/validators/brand.ts` but had no caller yet.
  `/admin/brands/[brandId]/edit` (`EditBrandForm`) mirrors the product edit page's shape. Brand names
  are now links to their edit page from `/admin/brands`.
- **Brand deletion is unconditionally safe and doesn't warn-block**: `Product.brandId` is `ON DELETE
  SET NULL` (confirmed in the `add_brand` migration SQL), so deleting a brand just un-brands its
  products rather than touching them. `DeleteBrandButton` still shows the affected product count in
  its confirm prompt so an admin isn't surprised, but there's no server-side guard preventing deletion
  of a brand that still has products — that's intentional.
- **Product deletion (`deleteProduct` in `src/server/actions/admin/products.ts`) is a genuine hard
  delete**, added alongside archive (archive already existed via `setProductStatus`; delete didn't).
  `ProductVariant`/`ProductImage`/`ProductCollection` all cascade automatically. `OrderItem` is `ON
  DELETE SET NULL`, so past orders keep their `titleSnapshot`/price/etc. and are unaffected.
  `CartItem` has no cascade — `ON DELETE RESTRICT` — so deleting a product currently sitting in
  *any* cart (including an abandoned guest cart) fails; `friendlyDbError`'s existing P2003/P2014
  handling already covers this with a clear message, no new code needed there. If that guard is ever
  in the way for real cleanup, the fix is deleting the blocking `CartItem` rows first in the same
  action — not relaxing the FK, since that guard is what stops a customer's cart from silently losing
  a line item.
- **Both delete buttons use `window.confirm`, not a dialog component.** `src/components/ui/dialog.tsx`
  exists (shadcn) but nothing in the app used it yet; a native confirm was simpler and consistent with
  the app's existing "no confirm dialogs anywhere yet" baseline. Revisit if a second destructive action
  needs a richer confirmation UI (e.g. "type the name to confirm").
- **Real product/brand data entry (replacing the seeded placeholders) is a data-entry task, not a
  code task** — it goes through the now-complete admin UI (`/admin/brands`, `/admin/products/new`)
  directly rather than a one-off script, since (unlike the Phase-4-era backfill scripts) there's no
  bulk transformation of existing rows involved, just new rows an admin enters by hand or a script the
  admin runs against their own real product photos/copy.
- **A one-off script, `prisma/add-real-brands.ts`, was added and run against the real database** to
  create the store's actual brands (Jack & Jones, Wrangler, American Eagle, Lee), sourcing logos from
  Wikimedia Commons via its `Special:FilePath` hotlink convention — freely licensed, no scraping. The
  5 seed-era placeholder brands and all 15 placeholder products were then deleted directly through the
  admin UI built here (not scripted), confirming the delete flows work end-to-end against production
  data, not just against local dev/test data.

Current phase: **Category (Collection) management — complete.** Follow-up to brand management: same
gap, different model. `/admin/collections` (list, create, edit, delete) and
`src/server/actions/admin/collections.ts` (`createCollection`/`updateCollection`/`deleteCollection`)
were built from scratch — unlike brands, there was no create action or admin page for `Collection` at
all before this, only a `db.collection.findMany()` picklist inside the product form. Full check
command passes. Decisions worth knowing about:

- **The Zod schemas already existed** (`collectionSchema`/`collectionUpdateSchema` in
  `src/lib/validators/product.ts`) but had never been wired to a server action — same situation as
  `brandUpdateSchema` was before the brand-management work. `createCollection`/`updateCollection`
  just needed to call them.
- **Collection deletion is unconditionally safe, mirroring brand deletion**:
  `ProductCollection.collectionId` is `ON DELETE CASCADE`, so deleting a category only removes the
  join-table rows — the products themselves are never touched, they just stop being grouped under
  that category (and drop out of the homepage hero/category-tile rotation if it was their only one,
  same graceful-skip behavior as an emptied-out collection always had).
  `DeleteCollectionButton` shows the affected product count in its confirm prompt for the same reason
  `DeleteBrandButton` does, with no server-side block.
- **The admin UI is labeled "Categories," not "Collections"** — matches how the storefront already
  talks about this concept ("Shop by category" on the homepage) even though the underlying model,
  routes (`/collections/[handle]`), and action names stay `Collection`/`collection*` for consistency
  with the schema. Same pattern as `Brand`'s admin/storefront wording never diverging, just inverted:
  here the *model* name and the *user-facing* name differ on purpose.
- **Found and fixed a real duplicate-JSX-prop bug while starting this work** (`npm run lint` failed
  immediately on `git checkout main` before any collection code was written): both
  `BrandsSection.tsx` and `brands/page.tsx` had two separate `unoptimized` props (each with its own
  explanatory comment) on the same `<Image>` — an artifact of the `fix/brand-logo-unoptimized-image`
  branch's fix and a later re-application of that same fix landing on `main` through two different
  merge paths (see git history around PRs #6/#7) without either merge flagging it as a conflict, since
  JSX doesn't reject duplicate props at the git level, only at lint/compile time. Fixed by keeping one
  copy of the prop and comment in each file. Worth remembering: a duplicate-prop bug like this can
  merge cleanly and only surface later, so it's worth running `npm run lint` right after any merge
  that touches the same lines from two directions, not just after your own edits.
- **Adding real categories is, like brands, a data-entry task** — the three seed-era placeholder
  categories (Everyday Essentials, Outerwear, Weekend) don't reflect the real catalog (currently
  Jack & Jones / Wrangler / American Eagle / Lee — denim- and casualwear-leaning), so the actual
  category list is a business decision for the store owner, entered through `/admin/collections`
  once decided rather than guessed here.

Current phase: **Storefront header icons — complete.** The "Cart (N)" text link and the separate
"Orders" / "Admin" / "Sign out" text links in the desktop nav are replaced with a bag icon (badge for
count) and a single user-icon dropdown. Full check command passes. Decisions worth knowing about:

- **`lucide-react` was already a dependency** (used by `src/components/ui/dialog.tsx` and
  `select.tsx`) but nothing storefront-facing used it yet — `CartIconLink.tsx` (`ShoppingBagIcon` +
  count badge, capped display at "9+") and `UserMenu.tsx` (`UserIcon` trigger, dropdown with
  `PackageIcon` Orders / `ShieldIcon` Admin / `LogOutIcon` Sign out) both follow the codebase's
  existing `*Icon`-suffix import convention.
- **`UserMenu` consolidates what used to be three separate nav links into one dropdown** — closes on
  outside click or Escape (plain `useRef` + a `mousedown`/`keydown` document listener, no dependency
  added; same class of interaction `MobileNav`'s hamburger already had, just with the close-on-outside
  behavior added on top since a dropdown that only closes via its own toggle button feels broken).
- **`MobileNav`'s hamburger panel was deliberately left as plain text links** (Orders/Admin/Sign out
  still spelled out inside it) — it's already a single consolidated menu behind one icon (the
  hamburger), so nesting another icon-triggered dropdown inside it would add a layer of indirection
  without removing any nav clutter. The always-visible mobile top bar did get the same cart-icon
  treatment as desktop, via the same shared `CartIconLink` component, since that one *is* directly
  parallel to its desktop counterpart.
- **Verified visually** (Playwright, local dev, guest cart) that the bag icon renders and the count
  badge appears correctly after an add-to-cart. The signed-in `UserMenu` dropdown itself couldn't be
  exercised the same way — this sandbox's local dev environment runs on placeholder Supabase Auth
  credentials (see CLAUDE.md section 6), so sign-in doesn't work end-to-end here regardless of this
  change. Worth a manual click-through on a real signed-in session after this ships.
- **This branch forked from `main` before `feat/collection-management` merged**, so it independently
  hit and re-fixed the same duplicate-`unoptimized`-prop bug in `BrandsSection.tsx`/`brands/page.tsx`
  documented above — resolved as a normal merge conflict (both sides had already converged on
  functionally the same fix, just slightly different comment wording) when this branch merged back
  into `main`, not a new bug.

Current phase: **Fixed the size/color picker for partial variant matrices — complete.** Real-catalog
bug, found via a live admin adding "American Eagle T-shirt" with two variants — M/Black (10 in stock)
and L/Navy (10 in stock), no M/Navy or L/Black — and seeing M and Black both render disabled on the
product page even though both had stock. Root cause and fix:

- **`VariantSelector.tsx` used to disable a size button whenever `size + selectedColor` had no
  matching variant**, and disable a color button whenever `selectedSize + color` had no match. That's
  correct for a full size×color grid, but a real product doesn't have to sell every size in every
  color — this product only ever had two variants total, on the diagonal, not four. With Navy
  selected, M got disabled (there's no M/Navy) even though M/Black exists and has stock; the shopper
  had no way to reach it.
- **Fixed by decoupling "is this size/color selectable at all" from "does it match what's currently
  selected."** A size button is now disabled only if *no* variant of that size, in *any* color, has
  stock (`sizeHasAnyStock`); same idea for color (`colorHasAnyStock`). Clicking a size or color that
  doesn't match the other current selection now auto-corrects the other dimension to whichever value
  actually pairs with it and has stock (`handleSelectSize`/`handleSelectColor`), instead of leaving
  the shopper stuck on a combination that doesn't exist.
- **No schema or server-action change** — this was entirely a client-side selection-logic bug, not a
  data or inventory-decrement issue. `matched`/`isOutOfStock`/`priceCents` (what actually gets added
  to cart) were already correctly derived from `selectedSize + selectedColor`; only which buttons were
  clickable, and what selecting one did to the other, needed fixing.
- **Verified with a temporary local product** (two variants, same diagonal pattern as the real bug
  report) via Playwright screenshots: initial state showed L/Navy selected with M and Black both
  enabled (not struck through); clicking M auto-switched color to Black; clicking Navy from there
  auto-switched size back to L. Test product and its throwaway brand were deleted after verifying —
  this fix needs no seed/backfill script since it only touches component logic.
- **No admin-side change needed** for this bug specifically — an admin can keep entering a partial
  matrix (e.g. one variant per size, different colors) exactly as they already were; the storefront
  now handles it correctly rather than requiring every size×color combination to exist just to make
  the picker usable.

Current phase: **Discount / promo codes — complete.** Requested outside the Phase 1–5 roadmap.
Scope was explicitly narrowed by the store owner up front: **percentage-off only** (no fixed-amount
codes), **whole-order only** (no per-product/brand/category codes), with all four common limit types —
expiration date, minimum order amount, one use per customer, and a max total redemption count. Full
check command passes, including new unit tests for the pure validation logic and new integration
tests covering every rejection path inside `placeOrder`. Decisions worth knowing about:

- **A new `DiscountCode` model** (`code`, `percentOff`, `isActive`, `expiresAt`, `minSubtotalCents`,
  `maxRedemptions`, `redemptionCount`) plus a nullable `Cart.appliedDiscountCode` string and four new
  nullable/defaulted fields on `Order` (`discountCodeId`, `discountCodeSnapshot`,
  `discountPercentSnapshot`, `discountCents`). See the field-level comments in `prisma/schema.prisma`
  for the full reasoning; the short version is in the next few bullets.
- **One use per customer per code is enforced at the database level**, not with a separate redemption
  table: `Order` has `@@unique([discountCodeId, userId])`. This works because Postgres treats every
  row with a NULL in a unique-index column as distinct from every other such row — the vast majority
  of orders have `discountCodeId = null` and are never constrained by this index at all; it only ever
  bites a real second order from the same user with the same non-null code.
- **Applying a code to the cart (`src/server/actions/discount.ts`) is a non-authoritative preview
  only.** It validates the code against the live subtotal and, if it checks out, just stores the code
  string on the cart — it never touches `DiscountCode.redemptionCount` and never permanently reserves
  anything. Only `placeOrder`'s transaction (`src/server/actions/order.ts`) does the real, final
  validation and redemption, re-running the exact same pure `validateDiscountCode` check
  (`src/lib/discount.ts`) from scratch rather than trusting whatever the cart page last showed —
  same "never trust pre-computed client/cart state" posture as the rest of this codebase.
- **Redemption-limit enforcement mirrors the existing inventory-decrement pattern**: advancing
  `redemptionCount` is a conditional `updateMany` (`WHERE redemptionCount < maxRedemptions`, or
  unconditional when there's no limit) inside `placeOrder`'s transaction, not a read-then-write — so
  two concurrent checkouts racing for the last redemption slot can't both succeed. Covered by the same
  style of real concurrency reasoning already used for stock (though the discount tests here cover
  each rejection path individually rather than a race test, since the redemption-limit race is
  structurally identical to the already-tested inventory race).
- **No separate `Order.totalCents` column was added.** The amount actually owed is always computed at
  display time as `subtotalCents - discountCents` (`calculateTotalCents` in
  `src/lib/cart-totals.ts`) rather than stored — avoids any backfill question for existing orders,
  which all default to `discountCents = 0` and so already compute the right total for free.
- **Order history is snapshotted, not live-linked**, the same philosophy `OrderItem.titleSnapshot`
  already established: `discountCodeSnapshot`/`discountPercentSnapshot`/`discountCents` are frozen at
  order time and never recomputed from the live `DiscountCode` row, which can later be edited or even
  deleted (`discountCodeId` is `ON DELETE SET NULL`) without changing what a past order displays.
- **Admin discount-code management (`/admin/discount-codes`) follows the same full-resend edit-form
  pattern as brands/categories** — the edit form is always pre-filled with the complete current row
  and resubmits every field, so a blank `expiresAt`/`minSubtotalCents`/`maxRedemptions` on save means
  "clear it," not "leave unchanged." `redemptionCount` is deliberately not editable through the form
  at all — it only ever advances inside `placeOrder`'s transaction.
- **The cart page (`/cart`) is the only place a code can be applied or removed** — `PromoCodeForm`, a
  small client component, calls `applyDiscountCode`/`removeDiscountCode` and then
  `router.refresh()`s so the discount line and total always reflect a fresh server read, not local
  component state. Checkout, order confirmation, account order history, and the admin order list/detail
  views all just *display* the resulting discount/total (`OrderDetail.tsx`'s shared component covers
  three of those four); none of them offer an input.
- **Verified with Playwright against local dev**: added an item to a guest cart, applied a made-up
  code (correct rejection message), then applied a real 10%-off code seeded directly into the local
  DB and confirmed the subtotal/discount/total math rendered correctly. The admin `/admin/discount-codes`
  route was only confirmed to redirect cleanly to `/login` rather than crash — this sandbox's
  placeholder Supabase Auth credentials mean a real signed-in admin session can't be exercised here
  (same limitation noted for `UserMenu` in the header-icons phase above).
- **The real Supabase Postgres database still needs this migration applied** — same as every schema
  change in this project, `prisma/migrations/20260820120316_add_discount_codes/migration.sql` was
  generated and applied against local dev Postgres only (this sandbox can't reach the real database —
  see section 6); running the equivalent `prisma migrate deploy` against the real project has to
  happen from the user's own machine before this feature works end-to-end in production.

Current phase: **Per-variant (per-color) product images — complete.** Closes a gap flagged during the
variant-model discussion above: `ProductImage` used to belong only to the whole product, so a shirt
in Black and Navy showed the exact same photo no matter which color a shopper picked. Full check
command passes. Decisions worth knowing about:

- **Images are tagged by color, not by full size+color variant.** Added a single nullable
  `ProductImage.color String?` column (matched against `ProductVariant.color` by exact string, not a
  foreign key — see the field's comment in `schema.prisma`) rather than a variant-level association.
  The reasoning: a photo of a black t-shirt is the same photo regardless of which size someone's
  looking at, so tying it to a specific `(size, color)` variant would just mean re-uploading the same
  picture once per size for no benefit. `color: null` means a general/all-colors photo — every
  existing product's images default to this, so nothing regresses until an admin actually tags
  something.
- **Gallery fallback is three levels, in `ProductDetail.tsx`'s `imagesForColor`**: exact color match
  first; if none, the product's untagged/general photos; if there are none of *those* either (a
  product that hasn't had any photos tagged yet), every photo it has — so a product with zero color
  tagging behaves exactly like the gallery always did, and partial tagging (some colors done, some
  not) degrades gracefully instead of showing a blank gallery for an untouched color.
- **Color selection was lifted out of `VariantSelector` into a new parent, `ProductDetail.tsx`**,
  since the gallery needs to react to it too. `VariantSelector` now takes `selectedColor`/
  `onColorChange` as controlled props instead of owning that piece of state itself; `selectedSize`
  and all the existing fallback-pairing logic (auto-correcting to a valid combination when a shopper
  picks a size/color that doesn't pair with the current selection) stayed put, since size doesn't
  affect which photos show. `ProductDetail` renders both `ProductGallery` and `VariantSelector` as
  fragment siblings (no wrapping element) so they still land as direct children of the page's
  existing two-column CSS grid.
- **The storefront product page (`page.tsx`) got thinner, not thicker** — it used to inline the
  brand/title/description JSX around `VariantSelector`; that all moved into `ProductDetail` too,
  since it needed to sit inside the same lifted-state component regardless. No behavior change there,
  just relocated.
- **Admin tagging happens in `ImageManager`** (`/admin/products/[id]/edit`): a color `<select>` next
  to the upload button (defaulting to "General") tags a new photo on upload, and each existing
  thumbnail gets its own small color `<select>` to retag it after the fact — added specifically so
  photos uploaded *before* this feature existed (all currently `color: null`) can be tagged without
  re-uploading. Both go through server-side validation (`uploadProductImage`/
  `updateProductImageColor` in `src/server/actions/admin/images.ts`) that checks the submitted color
  against the product's actual variant colors — a typo'd color can't silently create a tag that never
  matches anything in the storefront gallery. The color dropdowns only render at all when a product
  has more than one variant color; a single-color product has nothing worth tagging.
- **Verified with Playwright against local dev**: tagged a real product's two existing placeholder
  photos as "Black" and "White," confirmed the gallery's image `src` actually swaps when clicking
  those color buttons, and confirmed picking the product's third (untagged) color falls back to
  showing everything rather than a blank gallery. The admin image-tagging UI itself could only be
  confirmed to redirect cleanly to `/login` rather than crash — same placeholder-Supabase-Auth
  limitation as every other admin UI verified in this sandbox (see the discount-codes and
  header-icons phases above).
- **This branch was rebranched partway through**: it was originally cut from `main` before the
  discount-codes PR merged; once the user merged that PR mid-session, `main` was re-synced and this
  branch rebased onto the new tip (clean rebase, one straightforward conflict-free auto-merge in
  `schema.prisma`) rather than left to diverge and produce a messier merge later.
- **No new migration risk beyond the usual**: this is a single additive, nullable column
  (`prisma/migrations/20260821090000_add_product_image_color/migration.sql`) — applied to local dev
  Postgres only, same as every schema change in this project (see section 6). The equivalent
  `prisma migrate deploy` still needs to run against the real Supabase database from the user's own
  machine before this feature is live in production.

Current phase: **Customizable homepage hero carousel — complete.** The carousel used to be entirely
auto-generated (one slide per Collection, using its oldest active product's photo) with nothing an
admin could actually control. Replaced with an admin-managed `HeroBanner` model, a full
create/edit/delete/reorder admin UI at `/admin/hero-banners` with drag-and-drop ordering and a live
visual preview, and a graceful fallback to the old collection-derived behavior. Full check command
passes, including new unit tests for the scheduling logic and an integration test for reordering.
Decisions worth knowing about:

- **`HeroBanner` is its own model, not fields bolted onto `Collection`** — a banner doesn't have to
  correspond to a collection at all (a sale, an announcement, a brand spotlight), and a collection can
  now have zero, one, or several banners promoting it instead of being forced into a 1:1 relationship.
  Fields: `imageUrl`/`imageAltText` (a dedicated photo, never reused from `ProductImage` — hero photos
  want a different wide crop than product photos), `headline`/`subtext`, an optional `ctaLabel` +
  required `ctaUrl` (the whole slide is always a link to `ctaUrl`; `ctaLabel` just adds a visible
  button chip on top — see the next bullet), `position` for manual ordering, `isActive`, and an
  optional `startsAt`/`endsAt` scheduling window.
- **`HeroCarousel`'s `HeroSlide` type gained an optional `ctaLabel`**, rendered as a small button chip
  in the gradient overlay when present — without this, the field an admin fills in would've been
  collected but never actually shown anywhere, which felt like a trap. `HeroBannerPreview`
  (`src/components/admin`) is styled identically to this real slide markup on purpose, so what an
  admin sees while filling out the form is what the homepage will actually show, not an approximation
  — same aspect ratio, gradient, text layout, and CTA chip, reused via the same class names.
- **Scheduling reuses the discount-code date-input pattern**: a plain `<input type="date">` produces a
  "YYYY-MM-DD" string, converted to start-of-day/end-of-day UTC (`src/lib/heroBanners.ts`'s
  `startOfDayUtc`/`endOfDayUtc`, deliberately separate copies from `src/lib/discount.ts`'s — small
  enough to duplicate rather than couple two unrelated features through a shared file). "Is this
  banner live right now" is one pure, unit-tested predicate (`isHeroBannerLive`) used in three places
  that need to agree: the admin list's status badges, the homepage's actual filtering, and (indirectly
  through the same function) anywhere else that might show banners later.
- **The homepage falls back to the old collection-derived slides only when there are zero live
  banners** — fetches every `isActive` banner, filters with `isHeroBannerLive` in memory rather than
  trying to express the scheduling window as a SQL `WHERE` clause (there are only ever a handful of
  banners, so this isn't a real cost), and only reaches for `collectionsWithLead`'s slides if that
  filtered list comes up empty. This means an admin can delete every banner (or let them all expire)
  without ever leaving the homepage looking broken.
- **Banner creation is one step, not two** — unlike product images (added on a product's *existing*
  edit page), `createHeroBanner` takes the image file and every other field together in one `FormData`
  submission, since a banner with no photo isn't really a banner yet. `NewHeroBannerForm` shows an
  instant client-side preview of the picked file via `URL.createObjectURL`, revoked on unmount/reset to
  avoid leaking blob URLs. Editing keeps the image optional (a new file replaces the old one; leaving
  it empty keeps the current photo) — forcing a re-upload on every headline tweak would be a bad
  workflow.
- **Both the create and edit forms are one component wired two ways** conceptually (though
  implemented as two separate files, `NewHeroBannerForm`/`EditHeroBannerForm`, matching this
  codebase's existing brand/collection/discount-code pattern of separate new/edit forms rather than
  one form with a mode flag) — both render `HeroBannerPreview` from the same controlled state
  (`headline`/`subtext`/`ctaLabel`/an image URL, whether that's a blob preview or the persisted
  Supabase URL), so the live-preview behavior is identical in both places.
- **Drag-and-drop reordering is hand-rolled with native HTML5 drag events, not a library** — with only
  ever a handful of banners, this isn't a case that needs `@dnd-kit`/`react-beautiful-dnd`; same
  reasoning `HeroCarousel` itself already used to skip a carousel library. `HeroBannerReorderList`
  reorders its local list live as you drag over another card (immediate visual feedback), then
  persists the final order via `reorderHeroBanners` on drop — which does a full `position` rewrite
  for every id in the new order (a small `$transaction` of `updateMany` calls), not a partial "move
  this one item" patch, so the server never has to reconstruct drag intent from a diff.
- **Images share the existing `product-images` Supabase Storage bucket**, under a `hero-banners/`
  path prefix rather than a second bucket — creating a new public bucket is a manual one-time
  Supabase-dashboard step (see section 6's note on the original bucket), and there's no real benefit
  to a second one for the same public-read behavior. `src/server/storage.ts` was refactored slightly
  (shared internal `uploadToBucket`/`deleteFromBucket` helpers) so the product-image and hero-banner
  upload/delete functions aren't near-duplicates of each other.
- **Tests follow this codebase's actual established pattern, not the letter of section 5's rule**:
  plain CRUD (create/update/delete) for brands, collections, and discount codes has never had
  dedicated integration tests in this project — only pure lib logic and anything with real
  transactional/ordering logic does. So `heroBanners.test.ts` (pure `isHeroBannerLive`/date-helper
  unit tests, mirroring `discount.test.ts`) was written, plus one integration test for
  `reorderHeroBanners` specifically (the one action here that isn't just "validate then pass through
  to Prisma" — it turns a dragged-into order into a set of position writes). create/update/delete
  were left untested, consistent with how brand/collection/discount-code CRUD already were.
- **Verified with Playwright against local dev**: seeded a live banner directly in the database and
  confirmed it replaces the collection-derived carousel on the homepage, headline/subtext/CTA chip all
  render correctly, then deactivated it and added a future-scheduled one instead and confirmed the
  homepage correctly falls back to showing collections with no trace of either non-live banner. The
  admin `/admin/hero-banners` UI itself (the drag-and-drop list, the live preview while typing) could
  only be confirmed to redirect cleanly to `/login` rather than crash — same placeholder-Supabase-Auth
  limitation noted in every other admin-UI verification in this file. Worth a real click-through (drag
  a banner, watch the preview update as you type) on a signed-in admin session once this ships.
- **This migration is local-dev-only so far, like every other one** — the equivalent
  `prisma migrate deploy` needs to run against the real Supabase database from the user's own machine
  before this feature works in production (see section 6).

**Follow-up fixes (post-real-click-through feedback):** two UX issues surfaced once the feature was
actually clicked through on a real admin session — exactly the gap the note above flagged.

- **A newly created banner didn't show up in the reorder list without a manual page refresh.**
  `createHeroBanner` already called `revalidatePath`, but that only invalidates the Next.js cache — it
  doesn't make an already-mounted client component re-render with new data. `NewHeroBannerForm` now
  calls `router.refresh()` on success. That alone still wasn't enough, though: `HeroBannerReorderList`
  keeps its own working copy of `banners` in `useState` for drag-and-drop, and a plain prop change
  doesn't reset an already-initialized `useState`. Fixed by giving `<HeroBannerReorderList>` a
  `key={banners.map(b => b.id).join(",")}` in `AdminHeroBannersPage` — when the *set* of banner ids
  changes (add/delete elsewhere), React remounts the list with the fresh prop; reordering alone doesn't
  touch this key, so an in-progress or just-saved drag isn't disturbed by it.
- **Drag-and-drop reordering auto-saved on every drop**, which meant a stray or misclicked drag could
  silently commit a homepage-visible change with no way back. `HeroBannerReorderList` now keeps a
  `savedItems` copy alongside the working `items` copy; dropping only reorders `items` locally, and a
  "Save order" / "Discard" control pair appears only once `items` actually diverges from `savedItems`
  (compared by id sequence). This matches how every other admin form in this codebase already works —
  edit freely, then explicitly save — rather than being uniquely eager to persist.
- Full check (`npm run lint`, `npm run typecheck`, `npm run test` — 79/79, `npx next build`) passes.
  Verifying the actual drag/save/discard interaction still hits the same placeholder-Supabase-Auth wall
  as everything else admin-side in this sandbox — worth confirming on a real signed-in session.

Current phase: **Arabic / English bilingual, RTL-correct storefront — complete.** Scope was
explicitly narrowed by the store owner up front (see conversation history for the full comparison):
**storefront only** — the admin dashboard (`src/app/admin`) stays English/LTR, and product/brand/
category database *content* (titles, descriptions — whatever language an admin typed them in) is
**not** machine- or admin-translated and displays as-is regardless of UI locale. Everything else
user-facing in the storefront — every label, button, empty state, form field, and server-action
result/error message — is now bilingual and RTL-correct. Full check passes (79/79 tests, lint,
typecheck, build), plus a Playwright click-through of browse/product/cart/login/signup/collections
in both `/en` and `/ar` with screenshot verification of RTL mirroring. Decisions worth knowing about:

- **Routing is `next-intl` (`src/i18n/`) with `localePrefix: "always"`** (`/en/...` and `/ar/...`,
  no un-prefixed canonical route) — chosen over "as-needed" because the two locales are genuinely
  symmetric here (no "default language has no prefix" convention to preserve) and an always-explicit
  prefix removes any canonical-URL ambiguity for SEO. `src/proxy.ts` (Next.js 16 renamed
  `middleware.ts` → `proxy.ts`, same mechanism) resolves the locale and excludes `/admin`, `/api`,
  and static assets from its matcher — admin was never meant to be locale-routed at all.
- **Admin and the storefront are two independent root layouts, not one shared one** — the
  "multiple root layouts" pattern (new in Next.js 16.3, see `next/root-params` docs) is what makes
  `/admin/*` (English/LTR, no i18n machinery) and `/[locale]/(storefront)/*` (bilingual/RTL) coexist
  as siblings under `src/app/` with zero shared `app/layout.tsx`. `src/app/[locale]/layout.tsx` is the
  storefront's own root (`<html lang={locale} dir={dir}>` wrapping `NextIntlClientProvider`);
  `src/app/admin/layout.tsx` is a second, independent root (`<html lang="en" dir="ltr">`) around its
  existing unchanged nav — this is *why* admin needed no translation work at all, not just a scope
  choice: it's architecturally isolated from the i18n tree.
- **RTL layout correctness leaned on the platform wherever possible, with targeted fixes only where
  it doesn't hold.** Tailwind v4 ships logical CSS properties natively (`ms-`/`me-`, `ps-`/`pe-`,
  `start-`/`end-`, `text-start`/`text-end` — confirmed in `node_modules/tailwindcss/dist/lib.js`, no
  plugin needed) and both CSS Grid auto-placement and Flexbox's default `flex-row` are direction-aware,
  so the product-detail and checkout two-column grids mirror correctly with **zero** extra code. The
  one real bug this didn't cover: CSS `transform: translateX()` is *not* direction-aware (it always
  moves in the physical +X direction), which silently broke `HeroCarousel`'s slide track under RTL —
  fixed with an explicit sign flip (`const trackOffset = (isRtl ? 1 : -1) * index * 100`). Caught by
  reasoning through the transform before it ever shipped broken, not by a user report.
- **`dir="ltr"` "islands" pattern** applied to price displays (`PriceDisplay.tsx`), the promo-code
  input, and Latin/numeral-heavy form fields (postal code, phone, email, password) — matches real-world
  Arabic e-commerce convention (checked against a reference bilingual storefront the store owner
  pointed at before work started) of keeping Latin-alphabet/numeral content left-to-right even inside
  an RTL page, rather than mirroring digits and email addresses. Money formatting stays
  `Intl.NumberFormat("en-US", {currency:"USD"})` regardless of UI locale for the same reason — this was
  already true before this phase and stayed unchanged.
- **Every server action result/error message is now translated too, not just component-level UI
  text** — `cart.ts`, `discount.ts`, `order.ts`, and `auth.ts` all call `getTranslations` from
  `next-intl/server` (confirmed via live testing that this works correctly inside `"use server"`
  actions, not just Server/Client Components) and return a locale-appropriate string instead of a
  hardcoded English one. Two scoped exceptions, both commented in place: `order.ts`'s top-level Zod
  parse failure and `discount.ts`'s `applyDiscountCode` bypass their schema's raw issue message for a
  single translated fallback string, since both forms only ever fail one realistic way in practice
  (well-formed submissions from the UI; a parse failure means tampering, not a normal mistake).
  `auth.ts` goes one step further for `signUp`/`signIn` — `authIssueMessage()` maps a Zod failure to a
  translated string **per field** (name / email / password) rather than one generic fallback, since
  unlike checkout or a promo code, a real user genuinely can hit any of name-missing / bad-email /
  short-password on a normal signup attempt. Supabase's own error messages (e.g. from
  `admin.createUser`) are passed through untranslated in the fallback case — external, can't be
  localized from here — except the one common, recognizable case (duplicate email), which gets a real
  translated message.
- **Components shared between the (bilingual) storefront and the (permanently English) admin tree
  needed a translation strategy that doesn't crash outside a `NextIntlClientProvider`.**
  `SignOutButton` and `OrderStatusBadge` take optional label/labels props defaulting to English;
  storefront callers pass real translated values, admin callers pass nothing and get the English
  default. `OrderDetail` (too many strings for the prop-drilling approach to stay readable) instead
  uses a new `src/i18n/getTranslator.ts` — a context-free translator built on `createTranslator` from
  `use-intl/core`, taking an explicit `locale: AppLocale = "en"` rather than reading it from request
  context, so it works identically whether it's rendered from the locale-aware storefront tree or the
  locale-blind admin tree.
- **`FilterBar.tsx` and `checkout/page.tsx` both had to switch off plain `next/navigation` imports** —
  caught by an audit pass, not by a runtime bug. `checkout/page.tsx`'s empty-cart-redirect used
  `next/navigation`'s `redirect("/cart")`, which resolves to the *unprefixed* `/cart` (relying on the
  `NEXT_LOCALE` cookie the proxy already set on this same visit to bounce it back to the right locale)
  rather than being locale-safe outright; switched to `@/i18n/navigation`'s `redirect({ href, locale })`
  (paired with `getLocale()` from `next-intl/server`, since the locale-aware `redirect` requires it
  explicitly server-side, unlike its client-side `useRouter` counterpart which infers it).
  `FilterBar.tsx`'s `usePathname`/`useRouter` similarly moved to `@/i18n/navigation` — this one
  happened to work by accident under `localePrefix: "always"` (the raw pathname already includes the
  locale segment), but was inconsistent with the project's own navigation convention and would silently
  stop being safe if `routing.ts` ever adopted localized pathnames.
- **The Vitest suite broke in a way Playwright verification alone wouldn't have caught**: `cart.ts`,
  `order.ts`, and `auth.ts` importing `getTranslations` from `"next-intl/server"` made every test that
  exercises those actions (`cart.test.ts`, `order.test.ts`, `auth.test.ts`) throw `` `getTranslations`
  is not supported in Client Components `` — `next-intl/server`'s real implementation only resolves
  under Next's bundler-only `"react-server"` export condition, which Vitest never sets, so it always
  falls through to the client-only build outside of an actual Next.js build. Fixed by mocking
  `next-intl/server` in each of those three test files, driven off the real `messages/en.json` via
  `use-intl`'s own `createTranslator` (same primitive `getTranslator.ts` uses) rather than a naive
  key-echo stub — several existing assertions match on real English error substrings (e.g.
  `/no longer valid/i`, `/already used/i`), so the mock had to produce the *actual* translated text,
  not just any string. This was a latent bug from earlier in this same phase (as soon as `cart.ts` was
  first translated) that only surfaced once `npm run test` was run again — worth remembering that
  adding `next-intl/server` to any new server action needs the same mock added to its test file.
- **Playwright verification covered browse (homepage, brands, a collection with sort/filter),
  product detail (gallery + variant selector), add-to-cart, cart, login, and signup in both `/en` and
  `/ar`**, screenshot-confirmed RTL mirroring throughout (nav order, two-column grids, filter dropdown
  labels, Arabic plural forms rendering correctly per ICU category — e.g. "منتج/منتجان/3 منتجات"),
  and confirmed zero console/page errors in either locale. `FilterBar`'s sort-select was also
  interaction-tested (clicked a real option, confirmed the URL updated to `/ar/collections/...
  ?sort=price-asc` — locale prefix preserved). Checkout, order placement, and admin `/admin/hero-
  banners`-style UIs could only be confirmed to redirect cleanly rather than crash — same placeholder-
  Supabase-Auth limitation as every prior phase (see section 6); worth a real signed-in click-through
  of the checkout form and order-confirmation page once this ships.
- **No new Prisma migration** — this is a pure application-code/i18n feature, no schema changes, so
  there's no `prisma migrate deploy` reminder needed for this delivery (unlike most prior features).

**Follow-up (post-click-through feedback):** two real-catalog issues surfaced once the feature was
actually clicked through on `/ar` — same "verify on the real thing" gap the bilingual-storefront
phase above already flagged.

- **"Leo Fashion" (the store's own name) was being machine-translated to Arabic**, which read as
  wrong for a proper noun/wordmark the store owner said will likely become a logo image later.
  Fixed by keeping the literal string `"Leo Fashion"` in `messages/ar.json` (`Metadata.title`,
  `Nav.brandName`, `Home.title`) instead of an Arabic transliteration, and adding `dir="ltr"` to the
  nav wordmark link and the homepage `<h1>` so it stays left-to-right and left-aligned even inside
  an RTL page — same "island" pattern already used for prices/postal codes/phone numbers.
- **Catalog content (product/category/brand names and descriptions) not translating to Arabic
  turned out to be unwanted, not the agreed behavior** — the store owner wants these to actually
  translate, reversing the "stays as-is in whatever language it was entered" scope decision from the
  bilingual-storefront phase above. Implemented as **optional per-row Arabic overrides**, not a hard
  requirement or a full translations table: `Product.titleAr`/`descriptionAr`,
  `Collection.titleAr`/`descriptionAr`, `Brand.nameAr`/`descriptionAr` — all nullable, additive
  columns (`prisma/migrations/20260821080138_add_arabic_catalog_fields`). With only ever two locales
  (`src/i18n/routing.ts`), a join-table translations model would be pure overhead for what's really
  "one extra optional field per locale beyond the first."
- **One helper decides "which language wins," everywhere**: `src/lib/localizedContent.ts`'s
  `localize`/`localizeOptional` return the Arabic override when the current locale is `ar` *and* a
  real (non-blank) override has been entered, else fall back to the base field. Every storefront
  data-fetch site (homepage, nav, collection/brand listing + detail pages, product detail, cart,
  checkout) calls this once right after querying Prisma, then passes already-localized objects down
  to components — `ProductCard`, `CollectionCard`, `BrandsSection`, `CartLineItem`, etc. all needed
  **zero** changes, since they just render whatever `.title`/`.name`/`.description` they're handed.
  `locale` is typed as a plain `string` in the helper (not `AppLocale`) purely so it composes with
  `getLocale()`'s return type without a cast at every call site.
- **The admin dashboard always shows/edits the base field, never a localized one** — unchanged from
  the bilingual-storefront phase's scope: admin stays English/LTR-only. `NewProductForm`/
  `EditProductForm`, `NewCollectionForm`/`EditCollectionForm`, and `NewBrandForm`/`EditBrandForm` each
  gained an optional "(Arabic)" title/name + description block (RTL input via `dir="rtl"`, explicitly
  labeled "optional," explained as shown on the storefront when browsing in Arabic) below the existing
  fields — not a toggle or a separate tab, since this is genuinely optional per-row metadata most
  products won't have filled in yet.
- **`OrderItem.titleSnapshot` and `HeroBanner.headline`/`subtext` were deliberately left out of
  scope** — an order snapshot is a frozen historical record by design (same reasoning as the shipping
  address snapshot; a later Arabic override shouldn't rewrite what a past order shows), and hero
  banners are admin-authored marketing copy, not catalog data — extending localization to either
  would be new scope beyond "categories, products, and brand names."
- **Verified with Playwright against local dev**: temporarily set an Arabic override on a real brand,
  product, and category, confirmed `/ar` renders the Arabic text (and `/en` still renders the base
  text unchanged) on the brand detail page, category tile, and page `<html dir>`, then reverted those
  three rows back to `null` afterward so local dev data stays clean — no throwaway rows needed since
  this only touched existing seed/real rows' new optional columns.
- Full check (`npm run lint`, `npm run typecheck`, `npm run test` — 79/79, `npm run build`) passes.
- **This migration is local-dev-only so far, like every other one** — the equivalent
  `prisma migrate deploy` needs to run against the real Supabase database from the user's own machine
  before this feature works in production (see section 6). Until then, entering Arabic overrides in
  the admin UI against the real database will fail (the columns won't exist there yet).

Current phase: **In-store selling, phase 1 of 5: barcodes on variants — complete.** The physical shop
is moving off its old POS (Hesabate) and will sell through Leo Fashion itself, so in-store sales and
online orders share one stock count. Agreed plan: (1) barcodes, (2) a touch-friendly in-store sale
screen, (3) a staff role, (4) phone-camera scanning for stock checks/linking/counts, (5) returns and
an end-of-day report. A USB scanner (keyboard emulation, sends Enter) is the counter device.
Barcode sticker printing was deliberately dropped for now: branded tags already carry barcodes, and
unlabelled items can be sold by tapping them on screen. Decisions worth knowing about:

- **`ProductVariant.barcode String? @unique`**, per size + color (stock is per variant), nullable so
  the migration is additive (`20261216223000_add_variant_barcode`). Postgres allows many NULLs in a
  unique index, so unlinked variants never collide.
- **Codes are stored and looked up normalized** (`src/lib/barcode.ts`): Arabic-Indic and Persian
  digits → ASCII, whitespace/bidi marks stripped, upper-cased. A scanner types through the active
  keyboard layout, so on an Arabic layout digits can arrive as ٠-٩. Letters can't be recovered that
  way, so input with Arabic letters gets its own `arabicKeyboard` error telling staff to switch layout.
- **`src/server/actions/admin/barcodes.ts`** (`assignBarcode`, `clearBarcode`, `lookupBarcode`)
  returns error *codes*, not English strings, translated client-side (`AdminBarcodes` namespace,
  `src/components/admin/barcodeErrors.ts`) since the counter is used in Arabic. A code already on
  another variant is refused with that variant's name rather than silently moved; the unique index
  is the real guard against a race (P2002 → `taken`). `lookupBarcode` is the lookup phase 2's sale
  screen and phase 4's phone scanning will reuse; it reads live price (override or base) and stock.
- **`/admin/barcodes`**: scan-to-look-up box, search/"missing only" filter, and a table where each
  row's barcode field saves on Enter and jumps focus to the next row, so staff can link a rail of
  items scan after scan.
- Admin now lives under `src/app/[locale]/admin` and is bilingual (sections 2/7 above predate that).
- The signed-in admin UI couldn't be clicked through here (placeholder Supabase Auth, as before);
  `/en|ar/admin/barcodes` were confirmed to redirect cleanly to `/login`. Worth a real click-through
  with a scanner.
- **`prisma migrate deploy` must run against production before this branch merges to `main`.**

Current phase: **In-store selling, phase 2 of 5: the counter sale screen — complete.** Staff ring up
in-store sales on the website itself at `/[locale]/pos` (also linked from the admin sidebar as "In-store
sale"), so the shop and online orders share one stock count. Decisions worth knowing about:

- **A counter sale is an `Order` with `channel = in_store`**, not a separate table: new enums
  `OrderChannel` (`online`/`in_store`, default `online`) and `PaymentMethod` (`cash`/`card`), plus
  `Order.paymentMethod` and `Order.cashReceivedCents` (migration
  `20261217120000_add_in_store_sales`, additive). It's created already `delivered`, with no user and no
  address: `shippingName`/`shippingPhone` hold the optional customer name/phone, the other required
  shipping fields are empty strings. `Order` still has no payment *status* (section 2): this records
  only *how* the customer paid at the counter, for end-of-day totals.
- **`createInStoreSale` (`src/server/actions/admin/pos.ts`) follows `placeOrder`'s rules**: the screen
  sends only variant ids and quantities; prices (including live Sales) are re-read in the transaction,
  and stock comes off with the conditional `updateMany`, so the counter and an online checkout racing
  for the last unit can't both win (covered by a race test). Product status isn't checked: an archived
  item in the customer's hand is still sellable by barcode.
- **Counter discount is any whole percentage (0–100)**, chosen by staff, stored in
  `discountPercentSnapshot` with no `DiscountCode`. Cash sales record the cash received; change is
  computed (`src/lib/pos.ts`), never stored, and a cash amount below the total is refused server-side.
- **Scanning on the sale screen** checks the loaded catalog first, then falls back to `lookupBarcode`
  (for barcodes on products hidden from the grid). Printable keys typed while focus is elsewhere are
  redirected into the scan box, so a scan is never lost.
- **Receipt**: `/[locale]/pos/receipt/[orderId]` (`?print=1` opens the print dialog), an 80mm-wide
  column that also prints on A4. The receipt number is the same last-8-of-id as online order numbers.
- **Admin**: orders list gets an All/Online/In-store filter (`?channel=`) and an "In-store · Cash/Card"
  badge; an in-store order's detail page hides the status timeline/control and the shipping address and
  shows payment and customer instead. Analytics' revenue-by-delivery-zone puts counter sales in their own
  "In-store sales" bucket.
- Until phase 3 adds a staff role, only admins can open the sale screen. Verified in a local browser by
  temporarily stubbing `requireAdmin` (reverted): scan (incl. Arabic digits), unknown barcode, picker,
  discount, cash change, complete sale, receipt, admin list/detail. Worth a real click-through with a
  scanner and the shop's printer.
- **`prisma migrate deploy` must run against production before this branch merges to `main`.**

Current phase: **In-store selling, phase 3 of 5: staff role — complete.** Shop employees get their own
accounts with limited access. Decisions worth knowing about:

- **`UserRole` gained `staff`** (migration `20261217180000_add_staff_role`, additive, together with
  `Order.soldByUserId` and `StoreSettings.posMaxStaffDiscountPercent`). `requireStaff()` (admin *or*
  staff) sits next to `requireAdmin()` in `src/server/auth.ts`; `isStaffOrAdmin()` is the matching
  check for UI.
- **What staff can do is decided per action, not per menu**: `createInStoreSale`, the barcode actions,
  `adjustInventory`, `updateOrderStatus` and `markOrderViewed` use `requireStaff()`; every other admin
  action keeps `requireAdmin()`. Staff were explicitly allowed barcode linking, stock adjustments, and
  processing online orders, and see all in-store sales, not only their own.
- **Pages: the admin-only ones live in the `src/app/[locale]/admin/(owner)` route group**, whose layout
  calls `requireAdmin()` (URLs unchanged). The parent admin layout now calls `requireStaff()` and hides
  nav items not marked `staff: true`. **A new admin page belongs in `(owner)` unless staff are meant to
  see it.** `/admin` sends staff to Orders; signing in as staff with no `next` lands on `/pos`.
- **Staff discount limit**: `StoreSettings.posMaxStaffDiscountPercent` (default 20), set on
  `/admin/staff`, read through `getPosMaxDiscountPercent()` (admins: 100). Enforced in
  `createInStoreSale` (`discountTooHigh`); the sale screen also caps its buttons/input to it.
  `updateStoreSettings` now takes a partial object, so each settings control saves only its own field.
- **Each sale records who rang it up** (`Order.soldByUserId`, `ON DELETE SET NULL`) and its discount
  (`discountPercentSnapshot`/`discountCents`, plus both in the audit log entry). Shown on the admin
  order page ("sold by") and the receipt ("Served by").
- **`/admin/staff` (admin-only)**: add a staff member (creates a confirmed Supabase sign-in like sign-up
  does; an email that already has a customer account is promoted instead and keeps its password),
  remove access (back to `customer`; past sales stay linked), and the discount limit.
- Fixed a flaky test on the way: `order.guest-checkout.test.ts` compared the global `Address` count,
  which races with `order.test.ts` running in parallel; it now counts only its own address.
- Verified in a local browser with sign-in temporarily stubbed (reverted): staff nav, admin-only pages
  redirecting staff, the discount cap on the sale screen, a staff sale showing "Served by" on the
  receipt, and the `/admin/staff` page.
- **`prisma migrate deploy` must run against production before this branch merges to `main`.**

Current phase: **In-store selling, phase 5 of 5: returns and end-of-day report — complete.** Decisions
worth knowing about:

- **A return is its own record** (`Return` + `ReturnItem`, migration
  `20261218090000_add_returns_and_till`), never a change to the original `Order`, which keeps its
  totals and status. `OrderItem.returnedQuantity` counts units already returned and only advances
  through a conditional update in `createReturn` (`src/server/actions/admin/returns.ts`), the same
  pattern as stock, so two returns racing for the same units can't both succeed.
- **Returnable:** delivered orders only, in-store sales and online orders brought to the shop.
  Staff have a return window (`StoreSettings.posReturnWindowDays`, default 14, set on `/admin/staff`;
  `getReturnWindowDays()` → null for admins). No returns without the original sale.
- **The refund is what was paid**: `src/lib/returns.ts` splits the order's discount across lines
  (largest remainder, so lines add up to subtotal − discount exactly) and refunds partial returns
  as differences of cumulative amounts, so returning units one at a time refunds the same total as
  all at once. Never the delivery fee. Refund is cash or card (no store credit). Each item is
  restocked unless marked damaged (or its variant no longer exists).
- **Exchanges** are a return followed by a new sale; no combined screen.
- **Receipt numbers**: in-store sales get a digits-only `Order.receiptNumber` from the Postgres
  sequence `Order_receiptNumber_seq` (created in the migration, outside the Prisma schema; Prisma's
  diff ignores it), printed on the receipt as a Code 128 barcode (`bwip-js`, rendered server-side
  in `ReceiptBarcode`). Digits only because a scanner types letters wrongly on an Arabic layout.
  Older counter sales and online orders are found by the 8-character order number.
- **Shop days are cut in `Asia/Hebron`** (`src/lib/businessDay.ts`), not UTC.
- **Day report** (`/[locale]/admin/day-report`, staff-visible): in-store sales, discounts, refunds,
  net, cash/card split, per staff member, online orders for reference. Computed live
  (`src/server/dayReport.ts`). Staff see today only; admins pick any day. Printable (the admin
  header/sidebar are `print:hidden`).
- **Till** (`TillDay`, one per shop day): opening cash, then a closing count saved against the
  expected cash (opening + cash sales − cash refunds) frozen at closing. Staff open/close today's
  till once; admins can handle any day and close again to correct a count. The report warns when
  sales or refunds were recorded after closing.
- **Analytics subtracts returns** (added after phase 4): revenue loses each refund on the day of
  the return (same dating as the day report), profit gets back the cost of restocked units only
  (a damaged unit stays a loss), top products lose returned units at list price, and zones lose
  refunds in the original order's zone. The math is pure and unit-tested in `src/lib/analytics.ts`;
  `src/server/analytics.ts` only reads orders and returns. Discount-code usage is unchanged.
- Verified in a local browser with sign-in temporarily stubbed (reverted): sale → receipt with
  barcode → return by receipt number (one item damaged) → updated receipt → day report with till
  open/close, and the staff view of the report. The receipt barcode hasn't been read by a real
  scanner yet.
- **`prisma migrate deploy` must run against production before this branch merges to `main`.**

Current phase: **In-store selling, phase 4 of 5: phone camera scanning — complete** (built after
phase 5). `/[locale]/admin/scan` (staff-visible, "Camera scan") has three modes. Decisions worth
knowing about:

- **Camera reading is `@zxing/browser`** in `CameraScanner` (loaded on demand), not the native
  `BarcodeDetector`, which Safari on iPhone doesn't have. A code held in front of the camera reads
  once; it reads again only after it has left the view for ~1.2s, so counting isn't inflated by a
  steady hand. Needs HTTPS and camera permission; typing the code is always possible too.
- **Check stock**: `scanLookup` (`src/server/actions/admin/scan.ts`) returns the scanned item plus
  every size/color of its product with live stock and price.
- **Link barcode**: an unknown code → search products (`searchProductsForLink`) → tap a size/color
  → the existing `assignBarcode`, so the "never move a code silently" rule still holds. Replacing a
  variant's existing barcode asks for confirmation first.
- **Stock count**: each scan adds 1 (with +/−), kept on the phone in localStorage
  (`leo-fashion:stock-count:v1`) until applied or discarded. Review shows counted vs. website stock;
  other sizes/colors of the counted products that weren't scanned are listed, and only the ones
  ticked are set to 0. `applyStockCount` sets stock to `counted + (current − stock when first
  scanned)` (`src/lib/stockCount.ts`), locking each row (`FOR UPDATE`), so sales or returns during
  the count aren't overwritten. Each change is an `inventory.adjust` audit entry with reason
  "Stock count". Staff can apply counts.
- Verified in Playwright with a simulated phone and a fake camera feed showing a real EAN-13
  barcode (decoded by the page), plus count → reload (count kept) → review → apply, and linking a
  typed unknown code. Not yet tried on a real iPhone/Android phone.
- No migration.

Current phase: **Admin redesign (new look only) + automatic SKUs — complete.** Look and layout only;
what each page does and who can see it are unchanged (the mockup's new product-form/inventory
features were deferred). Decisions worth knowing about:

- **One scoped theme, not per-page restyling**: `.admin-theme` in `globals.css` (set on the admin
  layout's wrapper) overrides the shadcn colour variables (darker secondary text, one blue
  `--primary` accent) and Tailwind's `--text-xs/sm/base`, so every admin page gets larger, darker
  text without touching its classes. It also gives buttons/inputs a 40px minimum height and table
  headings a tinted band. The storefront and `/pos` are outside it and unchanged.
- **Menu** (`src/components/admin/AdminNav.tsx`): grouped (Selling / Products / Store / Management)
  with the current page highlighted. Below `lg` it's a slide-in panel, portalled to `<body>`
  because the sticky header's `backdrop-blur` would otherwise trap a `position: fixed` child.
  Nav items are still filtered by `staff: true` in `src/app/[locale]/admin/layout.tsx`.
- **`/admin` is now a "Today" home** for admins and staff (it used to redirect): waiting online
  orders, today's shop sales and till (from `getDayReport`/`TillDay`), low stock (≤
  `LOW_STOCK_THRESHOLD`), and shortcuts. Read-only.
- **Order status badges are coloured** (pending amber, processing blue, shipped purple, delivered
  green, cancelled red) in `OrderStatusBadge`, which the storefront's account pages share.
- **Product row actions**: Archive stays one click; edit / view in store / copy / delete moved into
  a "⋯" menu (`ProductRowMenu`), delete last, in red, always confirmed. On phones the products
  table is replaced by the card grid, and orders become cards.
- Admin dates use the admin's language (`ar-PS-u-nu-latn` / `en-GB`) instead of the server default.
- **SKUs are optional in the form and generated when blank** (`src/lib/sku.ts`, pure;
  `src/server/sku.ts`, uniqueness): `BRAND-NNNN-SIZE-COLOUR`, e.g. `LEE-4821-32-NAVY`. The brand
  code is initials or the first 4 letters; `NNNN` is a stable hash of the product id (no
  product-number column, so no migration); common Arabic colour/size names are translated and
  others get a short stable code. A taken SKU gets `-2`, `-3`, … rather than failing. Clearing a
  variant's SKU on the edit page regenerates it; a typed SKU is kept. Copied products get fresh
  automatic SKUs instead of `-COPY-<timestamp>`. Existing SKUs are untouched.
- No migration.

Current phase: **Admin products, new product and inventory pages (from the mockup) — complete.**
Follow-up to the redesign above, now with the features it had deferred. Decisions worth knowing about:

- **Products list** (`(owner)/products/page.tsx`): search by name (base or Arabic), SKU, or exact
  barcode (normalized), plus brand/category/status filters as URL params (`AdminProductFilters`).
  Rows show a thumbnail, brand, size/colour counts, the live sale price (`getBestSaleForProduct`), and
  a stock summary. The bulk bar can now publish / move to draft / archive selected products.
- **New product** is one page (`NewProductForm`): Arabic + English name/description, photos picked
  before saving, sizes × colours chips that generate every combination, and per-combination price
  override, quantity and barcode (Enter jumps to the next barcode, so a scanner can fill the column).
  "Save as draft" / "Publish" both call `createProduct`, which now **returns `{ productId }` instead
  of redirecting** (the form uploads photos after the product exists, then navigates to the edit
  page; `?photosFailed=n` reports uploads that failed), refuses taken/duplicate/Arabic-keyboard
  barcodes with an `errorCode`, and suffixes a taken slug with `-2`, `-3`, ….
- **Initial quantities at creation don't write an audit entry** (same as before this change); every
  later change still goes only through `adjustInventory`.
- **Inventory** (`InventoryTable`): filters all / low / sold out / no barcode, search, −/+ steppers
  that only change the screen, and one Save with a reason chip (stock arrived, count correction,
  damaged, other). Each changed row is still one `adjustInventory` call with its own audit entry.
  On phones the unsaved-changes box sticks to the bottom of the screen.
- Edit product page: settings/photos in a two-column layout with a stock card; sizes & colours table
  spans the full width.
- No migration.

Current phase: **Storefront redesign (phone-first) + reserve online, pick up in the shop — complete.**
Built from the storefront mockup (indigo `#1F3A5F` accent chosen by the owner). Decisions worth
knowing about:

- **Look**: `.store-theme` in `globals.css` (on the storefront layout's root) sets a warm off-white
  background and the shadcn variables; brand tokens `bg-brand`/`text-brand`, `brand-soft`, `sale`,
  `shop`/`shop-soft` (green, only for "in the shop"), `sand` (image backgrounds) live in `@theme`.
  Header is white with an indigo strip on top; the footer stays dark. Old homepage "showcase"
  sections (CategorySection, BrandsSection, BestSellers/NewArrivals sections, HomeIntro,
  SectionBand, CategoryTile, BestSellerItem) were removed; the homepage is now
  `src/components/storefront/home/HomeSections.tsx`.
- **Phones**: `BottomTabBar` (Home, Shop `/categories`, Search `/search`, Cart, Account) is fixed to
  the bottom below `sm`; the layout adds `pb-16` so it never covers content, the floating WhatsApp
  button is desktop-only, and the product page's add-to-cart sticks just above the bar.
  `/categories` and `/search` are new pages (both use `ShopDirectory`). Listing filters open as a
  bottom sheet with sizes first, plus one-tap size chips next to the Filter button.
- **"Available now" filter** (`?inStock=1`, `ProductFilterParams.inStock`): only products with
  stock, and with a size picked, only that size in stock. Stock is shared with the shop, so this
  also means "on the rail in Jenin". No per-product "in shop" flag.
- **Pickup is an `Order.fulfillment` of `pickup`** (enum `FulfillmentMethod`, default `delivery`;
  migration `20261226132026_add_store_pickup`, additive). A pickup order has no delivery zone, a fee
  of 0, empty `shippingLine1`/`shippingCity`, and `shippingName`/`shippingPhone` hold the contact
  (`pickupContact` in `placeOrderSchema`, phone validated like checkout phones). It reuses the
  normal status flow: **`shipped` is shown as "ready for pickup" and `delivered` as "collected"**
  (`src/lib/orderStatusLabels.ts`, used by badges, the timeline, the admin status control and the
  status emails). No status enum change, so transitions and tests are unchanged.
- **Pickup rules** are constants in `src/lib/shop.ts` (`PICKUP_READY_HOURS` 2, `PICKUP_HOLD_HOURS`
  48); there's no automatic expiry: staff cancel uncollected orders by hand. Staff tell the
  customer it's ready with the "WhatsApp: order is ready" button on the admin order page.
- **Shop details are settings**, not code: `StoreSettings.pickupEnabled`, `shopAddress`,
  `shopHours`, `shopWhatsApp` (normalized to digits, `05…` → `9725…`), `shopMapsUrl` (https only),
  edited at `/admin/shop` (admin-only). Blank means "use the default" from `src/lib/shop.ts`;
  `getStoreSettings().shop` always has values, `.shopOverrides` has the raw ones. Turning pickup off
  hides the option everywhere and `placeOrder` refuses pickup (`pickupUnavailable`).
- Verified in a local browser (phone and desktop, ar/en): homepage, categories, filters, search,
  product page, guest pickup checkout → confirmation, admin pickup order page, orders "Pickup"
  filter, and saving `/admin/shop` (sign-in temporarily stubbed, reverted). Not yet on real phones.
- **`prisma migrate deploy` must run against production before this branch merges to `main`.**

Current phase: **Stock imported from the old POS (Hesabate) — extra barcodes.** The shop's 484
in-stock Hesabate items are imported with a one-off SQL file (asked for instead of an admin import
page), built outside the repo from two Hesabate Excel exports ("أرصدة المخزون" stock balances +
"قائمة الأسعار" price list, joined on Hesabate's item number). Decisions worth knowing about:

- **`VariantBarcode`** (migration `20261226145354_add_variant_extra_barcodes`, additive): further
  barcodes that also resolve to a variant. Hesabate keeps one item per model/colour with every
  size's tag barcode on it and doesn't say which tag is which size, so these all point at a single
  "One size" variant until the owner splits sizes. `findVariantIdByBarcode` (`src/server/
  barcodeLookup.ts`) checks the main barcode, then extras; `lookupBarcode`, `scanLookup`,
  `assignBarcode` (refuses another variant's extra; promotes the variant's own extra to its main
  barcode), `createProduct`'s taken-check, and the products/inventory searches all use both.
- **Import shape**: colours of one model are grouped into one product (J&J by the leading 8-digit
  style number, AE by `NNNN-CCC`, colour = J&J colour words / AE colour code); everything else is
  one product. Size `One size`, SKU `HSB-<item no.>`, price = retail (most common in the group as
  base, others as overrides), cost from the price list, all **draft**. Brand comes from the name
  (Hesabate's categories were unreliable); unrecognised brands are left empty. Ids are fixed
  (`chsbp…imp`/`chsbv…imp`) and items whose barcodes are already on the site are skipped, so the
  file can be re-run safely.
- **Colour swatches, no colour names on the storefront** (follow-up): imported colour names are
  Hesabate's (J&J's "Navy Blazer"/"Moonbeam", AE's bare codes like "410"), not customer-friendly,
  so the product page and quick-add show only swatches, never the name (it stays in `aria-label`;
  the cart, orders and admin still show it). `colorSwatchValue` (`src/lib/colorSwatch.ts`) now
  knows J&J colour names, Arabic colour words, AE codes by family (first digit: 0 black … 8
  orange), and finds a known colour inside a longer name; an unknown one is a plain sand tile.
  Product titles are wrapped in `<bdi>` so an English title starting with a number isn't
  reordered on `/ar`.

Current phase: **Suppliers, purchases, expenses and money reports — complete.** From the owner's
notes after the shop visit. Admin-only except expenses. Decisions worth knowing about:

- **Models** (migration `20261227140036_add_suppliers_purchases_expenses`, additive): `Supplier`,
  `Purchase` + `PurchaseItem`, `SupplierPayment`, `Expense`, enums `PayoutMethod` (cash/card/transfer;
  separate from the customer-side `PaymentMethod`) and `ExpenseCategory` (rent, utilities, salaries,
  transport, packaging, other). Dates are shop-day strings chosen by whoever records them, so a
  purchase written down the next morning still lands on the right day.
- **A purchase adds its lines to stock and sets each variant's `costCents` to the price paid**
  (latest cost, not an average), with one `inventory.adjust` audit entry per line, reason
  "Purchase". What isn't paid at purchase time (`paidCents`) is owed to the supplier; later
  `SupplierPayment`s reduce it. Balance = Σ(total − paid) − Σ payments (`supplierBalanceCents`).
  Deleting a purchase (admin, for mistakes) takes its units back out with a conditional decrement
  and is refused (`stockAlreadySold`) if some were sold; costs aren't reverted. A supplier with
  purchases or payments can't be deleted.
- **Items not on the site yet** are created on the normal new-product page (linked from the
  purchase form, opens a new tab), then searched again — no separate quick-create flow.
- **Cash paid out comes out of the till**: `getDayReport` subtracts that day's cash expenses, cash
  paid at purchase, and cash supplier payments (`cashOut`) from `cashNetCents`, so closing the till
  expects less cash. Card/transfer payouts don't touch the drawer.
- **Expenses** (`/admin/expenses`, staff-visible): staff record today's only (`notToday`) and see
  today's list; admins pick a month, see it by category, and delete.
- **Reports** (`/admin/reports`, admin-only): day / month / year profit and loss — shop and online
  sales, refunds, revenue, cost of goods sold (cost snapshots of what was sold, minus restocked
  returns, same rules as analytics), gross profit, expenses by category, net profit; plus goods
  bought, paid to suppliers, and the total owed now. Purchases are deliberately **not** a cost:
  they become stock and count only when sold. Month/year views have a per-day/per-month breakdown.
  Math is pure and unit-tested in `src/lib/finance.ts`; reads in `src/server/finance.ts`.
- Verified in a local browser (Arabic, sign-in temporarily stubbed, reverted): add supplier →
  purchase by search with part payment → supplier statement + payment → expenses → reports →
  day report cash out.
- **`prisma migrate deploy` must run against production before this branch merges to `main`.**

Current phase: **Split sizes (phone scanner) — complete.** The Hesabate import put every size of a
model/colour into one `"One size"` variant (`ONE_SIZE`, `src/lib/sizes.ts`) holding all its tags. A
fourth mode on `/admin/scan` ("Split sizes", staff-visible) fixes that one tag at a time. Decisions:

- **`splitToSize({ barcode, size, quantity })`** (`src/server/actions/admin/scan.ts`): the scanned
  tag's product + colour gets the size (created if missing, automatic SKU, price override and cost
  copied from "One size"); the tag's barcode **moves** onto it (main barcode if free, else an extra);
  the size's stock is **set** to the count, and what it gained comes out of "One size" (never below
  0). Rows of that colour are locked (`FOR UPDATE`). Stock changes are `inventory.adjust` audit
  entries, reason "Split sizes"; the move is `variant.barcode.move`. This deliberately moves a code
  between variants (unlike `assignBarcode`), but only within the same product and colour.
- **`finishSplit({ variantId })`** deletes a colour's "One size" once a real size exists; leftover
  stock is written off (audited) and leftover tags are dropped with it. Refused while it's in a
  cart (`inCart`).
- Size picker: letter sizes (XS–3XL), jeans waists (28–40) and the product's other sizes, or a
  typed size; `normalizeSize` upper-cases letters and reads Arabic digits; `compareSizes` orders
  them for display.
- `ConfirmDialogProvider`'s default cancel button is now translated (`ConfirmDialog.cancel`); it
  was English on Arabic pages.
- Verified on a simulated phone (Arabic, typed tags, sign-in stubbed then reverted) with a real
  imported J&J hoodie: three tags → M/L/XL, finish → "One size" removed. No migration.

Current phase: **"Find photos by barcode" on the product edit page — complete.** Under Photos,
`FindPhotosByBarcode` links each colour's barcode to a Google Images search (new tab), with the
colour's other tags under "Nothing found? Try another tag". Staff save a photo and upload it with the
existing uploader; the site fetches nothing itself (no paid barcode database: poor coverage of
European clothing tags, and photos still need checking). `barcodesByColor` (`src/lib/barcode.ts`)
puts real EAN/UPC numbers first, since the old POS's own codes (`000002557`) aren't on the web. The
hint asks staff to prefer the brand's own site, as other shops' photos belong to them. No migration.

Current phase: **Cash-drawer shifts — complete.** The shop works two shifts a day, so the drawer is
counted per shift instead of once per day (from the owner's notes after a shop visit). Decisions:

- **`TillShift`** (migration `20261228162949_add_till_shifts`, additive) replaces `TillDay`, which stays in
  the schema for old rows but is no longer read or written (`till.ts`, `TillPanel` removed). A shift
  has a holder (`userId`), a per-day `number`, opening cash, and on ending the counted cash, the
  expected cash frozen at that moment, who ended it and a note.
- **One drawer, one open shift**: `startShift` (`src/server/actions/admin/shifts.ts`) takes a Postgres
  advisory lock and refuses (`alreadyOpen`) while any shift is open.
- **A shift's money is whatever was recorded while it was open** (`getShiftFigures(start, end)`,
  `src/server/shifts.ts`): counter sales, refunds, and cash paid out for expenses/purchases/supplier
  payments by `createdAt`, not by their written date, because that's when cash left the drawer. No
  shift ids on orders/returns, so nothing else changed. Sales made with no shift open still go
  through (not blocked) and the day report lists them as "made while no shift was open".
- **Blind count**: `endShift` saves the counted amount and only then returns expected and difference.
  Only the holder or an admin can end a shift; an admin can also re-count an ended one (expected is
  recomputed over the same window, audit `shift.recount`). The next shift's opening cash is
  pre-filled with the last count (`getSuggestedOpeningCents`).
- `ShiftControls` (start/end strip + dialogs) is on the sale screen, the admin home and the day
  report; the day report lists each shift (time, opening, cash sales, cash out, expected, counted,
  difference). Shift times are 24-hour because an Arabic "م/ص" scrambles a "from – to" range.
- Two roles stay as they are (admin/staff); the owner decided against per-person permissions.
- **`prisma migrate deploy` must run against production before this branch merges to `main`.**

Current phase: **Shorter receipts + receipt note — complete.** A printed counter receipt came out as a
full-length page on the 80mm roll (blank paper below the content, plus the browser's own date/URL
header and footer). Decisions:

- **`ReceiptActions` sizes the page to the receipt** (`fitTo="receipt"`): before printing (button,
  `?print=1`, or Ctrl+P via `beforeprint`) it measures `#receipt` and writes
  `@page { size: 80mm <height>mm; margin: 0 }`. Zero margins also drop the browser header/footer,
  which only print in the margins. The day report and reports pages use `ReceiptActions` without
  `fitTo` and still print on normal pages. Verified as a one-page 80×88mm PDF; not yet on the shop's
  printer, whose driver may still need its paper set to the roll / receipt size.
- **`StoreSettings.receiptNote`** (migration `20261228163759_add_receipt_note`, additive, column default
  "تبديل خلال 3 أيام", the owner's exchange policy) is printed bold at the bottom of every counter
  receipt; set on `/admin/shop`, blank prints nothing.
- The Arabic word for a shift is **شيفت** (owner's choice), not وردية.
- **`prisma migrate deploy` must run against production before this branch merges to `main`.**

Current phase: **Help page ("دليل الاستخدام") — complete.** Step-by-step guides for staff, from the
owner's notes. Decisions:

- **Guides are code, not database content**: `src/lib/helpGuides.ts` holds every guide in Arabic and
  English (title, steps, "good to know", "if something goes wrong", the page it's about). Steps quote
  button labels as the screens show them, so **a change to a button's label or a flow should update
  its guide in the same commit**. `helpGuides.test.ts` checks ids, both languages and the page map.
- **`/admin/help`** (staff-visible, last item in the admin menu): search (Arabic-insensitive to
  hamza/taa marbuta), cards by group (selling / products / stock / shop / owner only), the chosen
  guide beside them; `?guide=<id>` opens one. Owner-only guides (`ownerOnly`, e.g. adding products,
  staff, purchases, reports) are filtered out for staff, matching what their role can open.
- **The "?" button** (`HelpButton`) sits in the admin header and on the sale and returns screens. It
  picks guides by the current path (`helpGuideIdsForPath`, longest prefix; plain `/admin` pages fall
  back to shift / sale / online orders) and opens them in a dialog, so a sale or count in progress
  isn't lost. A new page with its own flow should get an entry in `GUIDES_BY_PATH`.
- No migration.

Current phase: **Counter discount as an amount — complete.** Staff asked (after the first real test
day) to type a discount in shekels so totals come out round, e.g. ₪130 off ₪980 → ₪850. Decisions:

- `inStoreSaleSchema.discountAmountCents` (optional) replaces `discountPercent` when given. The staff
  limit still applies as a percentage: `maxDiscountCents(subtotal, limit)` (`src/lib/pos.ts`) is
  exactly what the limit's own percentage button gives, checked in `createInStoreSale` against the
  subtotal from database prices (`discountTooHigh`). The sale screen caps a typed amount at that
  limit and says so, so what's shown is what's charged.
- An amount sale stores `discountCents` only, with `discountPercentSnapshot` **null** (its share is
  rarely whole); the receipt then prints plain "الخصم", and the sale screen shows the share with one
  decimal (`formatDiscountPercent`). Returns, reports and analytics already work from
  `discountCents`, so nothing else changed. No migration.

Current phase: **Always open in Arabic — complete.** `localeDetection: false` in `src/i18n/routing.ts`:
an unprefixed address (`/`, `/cart`, …) always redirects to `/ar/…`, ignoring the browser's
`Accept-Language` and the `NEXT_LOCALE` cookie, because many local customers have phones set to
English but shop in Arabic. `/en/…` links and the language switcher work as before. No migration.

Current phase: **Sales on credit (دين) — complete.** The owner asked for counter sales paid later, in
parts. Decisions:

- **A credit sale is `Order.paymentMethod = credit`** (new enum value; migration
  `20261230195925_add_credit_sales`, additive, with `CreditPayment` and `Return.debtReducedCents`). It
  needs the customer's name and phone (`creditNeedsCustomer`); anything paid at the counter is the
  first `CreditPayment` (cash or card), and paying it all is refused (`creditPaidTooMuch`: use
  cash/card). Owed = total − payments − returns' `debtReducedCents` (`creditBalanceCents`,
  `src/lib/credit.ts`).
- **`/admin/debts`** (staff-visible, "الديون"): who owes what, search by name/phone/receipt, and
  `recordCreditPayment` (`src/server/actions/admin/credit.ts`), which locks the order row
  (`FOR UPDATE`) so two payments can't pass the balance. No write-off yet: cancelling a debt is a
  bad-debt question for later.
- **Revenue vs. cash**: the sale counts as revenue on its day (reports, analytics unchanged). The
  drawer only counts money received: shift figures and the day report put credit sales in their own
  `credit` bucket and add `CreditPayment`s by `createdAt` to cash/card in.
- **Returns on a credit sale** come off what's owed first (`splitReturnValue`); `Return.refundCents`
  stays the value returned (what revenue subtracts), and only `refundCents − debtReducedCents` is
  handed back and counted as cash/card out. `createReturn` locks the order row too.
- Receipt shows paid/owed; the admin order page has a credit box linking to the debts page.
- Verified in a local browser (Arabic, sign-in stubbed then reverted): credit sale with part paid →
  receipt → payment on the debts page → day report → return taken off the debt.
- **`prisma migrate deploy` must run against staging and production before this branch merges.**

Current phase: **Cash withdrawals (سحب) and shift re-count — complete.** The owner takes most of the
drawer's cash home most days; recorded as nothing, every evening shift looked short. Decisions:

- **`CashWithdrawal`** (migration `20261230210605_add_cash_withdrawals`, additive): amount, shop day,
  note, who recorded it. **Not an expense**: profit reports don't subtract it (`/admin/reports` shows
  the period's total below net profit, for reference); it comes off the drawer of the shift it was
  recorded in, by `createdAt` (`ShiftFigures.withdrawals`, `DayReport.withdrawalsCents`).
- **`recordWithdrawal`** (`src/server/actions/admin/shifts.ts`, staff): into the open shift only;
  with no shift open it's refused (`noShift`) so cash can't fall between shifts, as the 30/12
  expenses did. An admin can pass an ended `shiftId`: it's dated just inside that shift's window
  and the shift's expected cash is recomputed (count kept). `deleteWithdrawal` is admin-only and
  recomputes the shift it was in.
- **"سحب" button** on the shift strip (`ShiftControls`) while a shift is open. **Day report**:
  "سحب المالك" row, a list of the day's withdrawals (admin can delete), and per ended shift
  (admin) "إعادة العد" (re-count via `endShift`) and "إضافة سحب" (`ShiftRowActions`).
- Rule for staff (help guide `withdraw`): spent on the shop → المصاريف; taken by the owner → سحب;
  both before ending the shift.
- **`prisma migrate deploy` must run against staging and production before this branch merges.**

Current phase: **Extra barcodes on the barcodes page — complete.** Clearing an imported item's barcode
on `/admin/barcodes` only cleared its main one; the item still answered to its other Hesabate tags
(`VariantBarcode`), which no screen showed. Each row now lists them under "باركودات أخرى لهذه القطعة"
with a × that calls `removeExtraBarcode` (`src/server/actions/admin/barcodes.ts`, staff, confirmed,
audit `variant.barcode.extra.remove`), and the page's search also matches extra barcodes. No migration.
