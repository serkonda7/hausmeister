# Agent briefing

Hausmeister: self-hosted family asset manager. Bun 1.4, TanStack Start (Solid, SPA, Nitro bun preset), SQLite via `bun:sqlite` + Drizzle, Better Auth, plain CSS + `@serkonda7/solid-components` (native elements for the rest: popover API, `<dialog>`), Paraglide (German only). Dependencies are pinned exactly: `bun add --exact`, and only on purpose.

## Commands
`bun run dev` · `build` · `lint` (writes fixes) · `check` (lint + typecheck; run before finishing) · `db:generate` (after schema edits) · `gen` (route tree + Paraglide) · `create-admin-invite`. No automated tests.

## Finding code
The repo is indexed by CodeGraph (`.codegraph/`). Before grepping or reading files, ask it: the `codegraph_explore` MCP tool, or `codegraph explore "<symbol names or question>"` in the shell. It returns the relevant source and the call paths between symbols.

## Layout
- `src/routes/`: file routes; login-only pages under `_authed/`; server routes (`api/v1/*`, `files.*`, `health.ts`) too.
- `src/server/<feature>/`: usually `service.ts` (logic, takes `db, ctx`) + `functions.ts` (server functions; `auth`, `admin`, `search`, `jobs` differ). Auth in `auth/`, permissions in `authz/`, jobs in `jobs/`.
- `src/lib/<feature>/`: shared code: Zod inputs, output types, query options (`queries.ts`), German labels and error texts.
- `src/components/ui/`: primitives; icons are Tabler path data in `ui/icons.tsx` (copy new ones in, no icon package; `iconOf(name)` for `icon` props). `modal`, `combobox`, `pill`, `search-bar`, `color-input` wrap solid-components with German texts: import those, not the package (`SegmentedControl`, `NavSidebar` come straight from it). Library docs: `node_modules/@serkonda7/solid-components/docs.md`. Navigation: `src/lib/nav.ts`, admin sections: `src/lib/admin-sections.ts`.
- `src/styles/`: plain CSS in cascade layers (`app.css` is the entry: tokens, layer order, imports). `layout.css` has the layout primitives (`stack`, `cluster`, `row`, `split`, `columns`, `gap-*`), `utilities.css` the text roles (`hint`, `fine-print`, `label-text`, `page-title`, `link`, …), `ui.css` the primitives, the rest one file per area.
- `messages/de.json`: all UI strings. `drizzle/`: migrations (commit them).

## Rules
- English code and comments. Every user-facing string goes in `messages/de.json` (`m.key()` from `~/paraglide/messages`), never inline.
- Server functions that touch data use `authMiddleware` or `roleMiddleware(...)`; server routes use `withAuth`. Admin section routes also call `guardSection` in `beforeLoad`.
- **Authorization lives only in `src/server/authz`.** Lists and search AND `visibleItemsWhere(ctx)` into SQL; never filter items in JS. Load one item with `loadItemForCtx`/`requireItemForCtx`. Never return a raw row: serialize with `serializeItem`/`serializeItemsForCtx` (drops price and receipts below `edit`). Items the caller can't see answer **404, never 403**.
- Errors: throw codes (`ItemsError("CODE")`, `HttpError(409, "CODE")`), map them to German in `src/lib/items/errors.ts` / `src/lib/error-text.ts`; call server functions from the UI through `runAction`.
- Item writes take the `version` they read (optimistic locking; `VERSION_CONFLICT` → reload).
- Writing items outside their modules: call `reindexItems(tx, ids)` and keep `items.name_sort` in sync. Quantity changes go through `recordStockChange`. Notifications via `notify(tx, …)` inside the writer's transaction; new kinds in `src/lib/notifications.ts`.
- Never delete attachment files yourself (`enqueueBlobGc` or the nightly sweep). Job handlers must be idempotent.
- Schema: edit `src/server/db/schema.ts`, `bun run db:generate`, commit `drizzle/*`. Ids `$defaultFn(Bun.randomUUIDv7)`, timestamps `timestamp_ms`. `bun:sqlite` is synchronous: `.all()/.get()/.run()`, `db.transaction` takes a sync callback.
- Users come only from invites; admin changes go through `src/server/admin/users.ts` (guards: last admin, self-disable).

## Gotchas
- SPA: the server renders only the shell; loaders and components run in the browser, but route modules are still imported on the server, so guard `window`/`localStorage` at module load. The root `beforeLoad` (session) also runs on the server: keep it cheap.
- Loaders: start every query the page reads with `ensureQueryData` (or `void prefetchQuery`), all at once, or the page suspends for a second round trip. Keep query options in `src/lib/**/queries.ts`, not in components (loader imports land in the entry chunk).
- CSP in production: no hand-written `<script>`/`<style>` elements, no `eval`/`new Function`. `src/lib/zod-config.ts` must stay the first import of `router.tsx` (Zod jitless).
- Styling: compose `layout.css` primitives and `utilities.css` roles; anything else gets a named block class in the area's CSS file (no inline styles except dynamic colours). Use the tokens (`--space-*`, `--text-*`, colours) instead of raw values. Breakpoints: 40rem and 48rem (and 64rem for wide layouts).
- Choices: `Combobox` for many options (`name` + `defaultValue` for plain forms), `MultiCombobox` for several, `SegmentedControl` for a few; no native `<select>`. Theme them via the CSS variables in `src/styles/app.css`.
- `Modal` is a native `<dialog>` in the top layer: whatever must show above it needs the top layer too (the toast region is a popover for that).
- Links to routes that don't exist yet fail typecheck: cast `to={"/x" as "/"}`.
- Non-GET requests with a foreign `Origin` get 403; send `Origin: <ORIGIN>` from curl.
- Close the DB with `closeDb()`, never `$client.close()`. Long-running work watches the job `signal`.
- Don't edit `src/routeTree.gen.ts` or `src/paraglide/` (generated).
