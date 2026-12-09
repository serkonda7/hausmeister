# Agent briefing

Hausmeister: self-hosted family asset manager. Bun 1.4, TanStack Start (Solid, SPA, Nitro bun preset), SQLite via `bun:sqlite` + Drizzle, Better Auth, plain CSS + `@serkonda7/solid-components` (native elements for the rest: popover API, `<dialog>`), Paraglide (German only). Dependencies are pinned exactly: `bun add --exact` in the workspace that imports them (`--cwd frontend` etc.), and only on purpose; versions used by several workspaces go in the root `catalog` (`"catalog:"`).

## Commands
From the root: `bun run dev` · `build` · `lint` (writes fixes) · `check` (lint + typecheck of every workspace; run before finishing) · `db:generate` (after schema edits) · `gen` (route tree + Paraglide) · `create-admin-invite`. `dev`, `build`, `gen` and `typecheck` run through Turborepo (`turbo.json`, cached in `.turbo/`). No automated tests. The app runs in `frontend/` (dev data in `frontend/data/`).

## Finding code
The repo is indexed by CodeGraph (`.codegraph/`). Before grepping or reading files, ask it: the `codegraph_explore` MCP tool, or `codegraph explore "<symbol names or question>"` in the shell. It returns the relevant source and the call paths between symbols.

## Layout
Bun workspaces (isolated installs). `shared` imports backend *types* through a tsconfig `paths` mapping, not a workspace dependency: Turborepo rejects a cyclic package graph.
- `frontend/`: the TanStack Start app, the only thing that builds (`frontend/.output`). `vite.config.ts`, `src/server.ts` (server entry), routes, UI. Imports the other workspaces as `backend/src/…` and `shared/src/…`; `~/` is `frontend/src/`.
- `backend/`: server code (services, server functions, DB, auth, jobs), `src/startup.ts` (Nitro plugin), `drizzle/`. Relative imports only.
- `packages/shared/`: code both sides import (Zod inputs, output types, constants, `format`, `warranty`, item-type fields, error texts) and the i18n project (`messages/`, `project.inlang/`, generated `src/paraglide/`). Relative imports only.

- `frontend/src/routes/`: file routes; login-only pages under `_authed/`; server routes (`api/v1/*`, `files.*`, `health.ts`) too.
- `backend/src/<feature>/`: usually `service.ts` (logic, takes `db, ctx`) + `functions.ts` (server functions; `auth`, `admin`, `search`, `jobs` differ). Auth in `auth/`, permissions in `authz/`, jobs in `jobs/`.
- `frontend/src/lib/<feature>/`: UI-side code: query options (`queries.ts`), German labels, forms. `packages/shared/src/<feature>/`: what the backend needs too (Zod inputs, output types, error texts).
- `frontend/src/components/ui/`: primitives; icons are Tabler path data in `ui/icons.tsx` (copy new ones in, no icon package; `iconOf(name)` for `icon` props). `modal`, `combobox`, `pill`, `search-bar`, `color-input` wrap solid-components with German texts: import those, not the package (`SegmentedControl`, `NavSidebar` come straight from it). Library docs: `frontend/node_modules/@serkonda7/solid-components/docs.md`. Navigation: `frontend/src/lib/nav.ts`, admin sections: `frontend/src/lib/admin-sections.ts`.
- `frontend/src/styles/`: plain CSS in cascade layers (`app.css` is the entry: tokens, layer order, imports). `layout.css` has the layout primitives (`stack`, `cluster`, `row`, `split`, `columns`, `gap-*`), `utilities.css` the text roles (`hint`, `fine-print`, `label-text`, `page-title`, `link`, …), `ui.css` the primitives, the rest one file per area.
- `packages/shared/messages/de.json`: all UI strings. `backend/drizzle/`: migrations (commit them).

## Rules
- English code and comments. Every user-facing string goes in `packages/shared/messages/de.json` (`m.key()` from `shared/src/paraglide/messages`, or relative inside `packages/shared`), never inline.
- Server functions that touch data use `authMiddleware` or `roleMiddleware(...)`; server routes use `withAuth`. Admin section routes also call `guardSection` in `beforeLoad`.
- **Authorization lives only in `backend/src/authz`.** Lists and search AND `visibleItemsWhere(ctx)` into SQL; never filter items in JS. Load one item with `loadItemForCtx`/`requireItemForCtx`. Never return a raw row: serialize with `serializeItem`/`serializeItemsForCtx` (drops price and receipts below `edit`). Items the caller can't see answer **404, never 403**.
- Errors: throw codes (`ItemsError("CODE")`, `HttpError(409, "CODE")`), map them to German in `packages/shared/src/items/errors.ts` / `packages/shared/src/error-text.ts`; call server functions from the UI through `runAction`.
- Item writes take the `version` they read (optimistic locking; `VERSION_CONFLICT` → reload).
- Writing items outside their modules: call `reindexItems(tx, ids)` and keep `items.name_sort` in sync. Quantity changes go through `recordStockChange`. Notifications via `notify(tx, …)` inside the writer's transaction; new kinds in `packages/shared/src/notifications.ts`.
- Never delete attachment files yourself (`enqueueBlobGc` or the nightly sweep). Job handlers must be idempotent.
- Schema: edit `backend/src/db/schema.ts`, `bun run db:generate`, commit `backend/drizzle/*`. Ids `$defaultFn(Bun.randomUUIDv7)`, timestamps `timestamp_ms`. `bun:sqlite` is synchronous: `.all()/.get()/.run()`, `db.transaction` takes a sync callback.
- Users come only from invites; admin changes go through `backend/src/admin/users.ts` (guards: last admin, self-disable).

## Gotchas
- SPA: the server renders only the shell; loaders and components run in the browser, but route modules are still imported on the server, so guard `window`/`localStorage` at module load. The root `beforeLoad` (session) also runs on the server: keep it cheap.
- Loaders: start every query the page reads with `ensureQueryData` (or `void prefetchQuery`), all at once, or the page suspends for a second round trip. Keep query options in `frontend/src/lib/**/queries.ts`, not in components (loader imports land in the entry chunk).
- CSP in production: no hand-written `<script>`/`<style>` elements, no `eval`/`new Function`. `frontend/src/lib/zod-config.ts` must stay the first import of `router.tsx` (Zod jitless).
- Styling: compose `layout.css` primitives and `utilities.css` roles; anything else gets a named block class in the area's CSS file (no inline styles except dynamic colours). Use the tokens (`--space-*`, `--text-*`, colours) instead of raw values. Breakpoints: 40rem and 48rem (and 64rem for wide layouts).
- Choices: `Combobox` for many options (`name` + `defaultValue` for plain forms), `MultiCombobox` for several, `SegmentedControl` for a few; no native `<select>`. Theme them via the CSS variables in `frontend/src/styles/app.css`.
- `Modal` is a native `<dialog>` in the top layer: whatever must show above it needs the top layer too (the toast region is a popover for that).
- Links to routes that don't exist yet fail typecheck: cast `to={"/x" as "/"}`.
- Non-GET requests with a foreign `Origin` get 403; send `Origin: <ORIGIN>` from curl.
- Close the DB with `closeDb()`, never `$client.close()`. Long-running work watches the job `signal`.
- Don't edit `frontend/src/routeTree.gen.ts` or `packages/shared/src/paraglide/` (generated).
