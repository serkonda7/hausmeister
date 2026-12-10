# Agent briefing

Hausmeister: self-hosted family asset manager. Bun 1.4, Solid SPA (Vite, TanStack Router + Query) talking to a Hono server on Bun through a small typed RPC layer, SQLite via `bun:sqlite` + Drizzle, Better Auth, plain CSS + `@serkonda7/solid-components` (native elements for the rest: popover API, `<dialog>`), Paraglide (German only). Dependencies are pinned exactly: `bun add --exact` in the workspace that imports them (`--cwd frontend` etc.), and only on purpose; versions used by several workspaces go in the root `catalog` (`"catalog:"`).

## Commands
From the root: `bun run dev` · `build` · `lint` (writes fixes) · `check` (lint + typecheck of every workspace; run before finishing) · `db:generate` (after schema edits) · `gen` (route tree + Paraglide) · `create-admin-invite`. `dev`, `build`, `gen` and `typecheck` run through Turborepo (`turbo.json`, cached in `.turbo/`). No automated tests. `dev` starts Vite on :3000, which proxies `/api`, `/files` and `/health` to the backend on :3001 (dev data in `backend/data/`); in production the backend serves the built SPA itself.

## Finding code
The repo is indexed by CodeGraph (`.codegraph/`). Before grepping or reading files, ask it: the `codegraph_explore` MCP tool, or `codegraph explore "<symbol names or question>"` in the shell. It returns the relevant source and the call paths between symbols.

## Layout
Bun workspaces (isolated installs). `shared` imports backend *types* through a tsconfig `paths` mapping, not a workspace dependency: Turborepo rejects a cyclic package graph.
- `frontend/`: the SPA (`vite.config.ts`, `index.html`, `src/main.tsx`, routes, UI), built to `frontend/dist`. Imports `shared/src/…`, and from `backend/src/…` only types (the RPC client's `AppRouter`, output types); `~/` is `frontend/src/`.
- `backend/`: the server, bundled to `backend/dist` (services, procedures, DB, auth, jobs), `drizzle/`. `src/server.ts` is the entry (startup, `Bun.serve`, shutdown), `src/app.ts` the Hono app with every HTTP route. Relative imports only.
- `packages/shared/`: code both sides import (ArkType inputs, output types, constants, `format`, `warranty`, item-type fields, error texts) and the i18n project (`messages/`, `project.inlang/`, generated `src/paraglide/`). Relative imports only.

- `frontend/src/routes/`: file routes (pages only); login-only pages under `_authed/`. HTTP routes (`/api/auth`, `/api/v1/*`, `/files/:id`, `/health`) live in `backend/src/app.ts`.
- `backend/src/<feature>/`: usually `service.ts` (logic, takes `db, ctx`) + `rpc.ts` (its procedures; `auth`, `admin`, `search`, `jobs` differ), registered in `backend/src/rpc/router.ts`. Auth in `auth/`, permissions in `authz/`, jobs in `jobs/`, HTTP plumbing (CSRF, CSP, errors, static files) in `http/`.
- `frontend/src/lib/<feature>/`: UI-side code: query options (`queries.ts`), German labels, forms. `packages/shared/src/<feature>/`: what the backend needs too (ArkType inputs, output types, error texts).
- `frontend/src/components/ui/`: primitives; icons are `@tabler/icons-solidjs` components mapped to names in `ui/icons.tsx` (add new ones there as plain named imports, which the `tablerIcons()` Vite plugin rewrites to per-icon modules; `iconOf(name)` for `icon` props). `modal`, `combobox`, `pill`, `search-bar`, `color-input` wrap solid-components with German texts: import those, not the package (`SegmentedControl`, `NavSidebar` come straight from it). Library docs: `frontend/node_modules/@serkonda7/solid-components/docs.md`. Navigation: `frontend/src/lib/nav.ts`, admin sections: `frontend/src/lib/admin-sections.ts`.
- `frontend/src/styles/`: plain CSS in cascade layers (`app.css` is the entry: tokens, layer order, imports). `layout.css` has the layout primitives (`stack`, `cluster`, `row`, `split`, `columns`, `gap-*`), `utilities.css` the text roles (`hint`, `fine-print`, `label-text`, `page-title`, `link`, …), `ui.css` the primitives, the rest one file per area.
- `packages/shared/messages/de.json`: all UI strings. `backend/drizzle/`: migrations (commit them).

## Rules
- English code and comments. Every user-facing string goes in `packages/shared/messages/de.json` (`m.key()` from `shared/src/paraglide/messages`, or relative inside `packages/shared`), never inline.
- The UI's server API is procedures: `procedure({ input, roles }, ({ ctx, data, c }) => …)` in the feature's `rpc.ts`, added to `backend/src/rpc/router.ts`, called from the UI as `rpc.<namespace>.<name>(input)` (`frontend/src/lib/rpc.ts`, typed from the router). They require a session unless `public: true` (only the invite page). Plain HTTP routes in `app.ts` use `requireAuth(...roles)` and read `c.var.ctx`. Admin section routes also call `guardSection` in `beforeLoad`.
- **Authorization lives only in `backend/src/authz`.** Lists and search AND `visibleItemsWhere(ctx)` into SQL; never filter items in JS. Load one item with `loadItemForCtx`/`requireItemForCtx`. Never return a raw row: serialize with `serializeItem`/`serializeItemsForCtx` (drops price and receipts below `edit`). Items the caller can't see answer **404, never 403**.
- Errors: throw codes (`ItemsError("CODE")`, `HttpError(409, "CODE")`), map them to German in `packages/shared/src/items/errors.ts` / `packages/shared/src/error-text.ts`; call procedures from the UI through `runAction`. Procedures answer `{ error: "CODE" }` with the status and the client throws `new Error("CODE")`; anything else becomes 500 `INTERNAL` (`backend/src/http/errors.ts`). Dates, Maps and Sets survive the wire (`shared/src/rpc.ts`).
- Item writes take the `version` they read (optimistic locking; `VERSION_CONFLICT` → reload).
- Writing items outside their modules: call `reindexItems(tx, ids)` and keep `items.name_sort` in sync. Quantity changes go through `recordStockChange`. Notifications via `notify(tx, …)` inside the writer's transaction; new kinds in `packages/shared/src/notifications.ts`.
- Never delete attachment files yourself (`enqueueBlobGc` or the nightly sweep). Job handlers must be idempotent.
- Schema: edit `backend/src/db/schema.ts`, `bun run db:generate`, commit `backend/drizzle/*`. Ids `$defaultFn(Bun.randomUUIDv7)`, timestamps `timestamp_ms`. `bun:sqlite` is synchronous: `.all()/.get()/.run()`, `db.transaction` takes a sync callback.
- Users come only from invites; admin changes go through `backend/src/admin/users.ts` (guards: last admin, self-disable).

## Gotchas
- SPA: everything under `frontend/src` runs only in the browser. The root `beforeLoad` fetches the session (`rpcGet('auth', 'session')`, preloaded by `index.html`) before any page loads: keep it cheap.
- Query data from Solid Query is a store proxy: `unwrap` it before `structuredClone` or handing it to code that copies it.
- Loaders: start every query the page reads with `ensureQueryData` (or `void prefetchQuery`), all at once, or the page suspends for a second round trip. Keep query options in `frontend/src/lib/**/queries.ts`, not in components (loader imports land in the entry chunk).
- Entry chunk: a route's `validateSearch`, `beforeLoad` and their imports load with the app's first byte. Parse search params with `frontend/src/lib/search-params.ts`, not ArkType (it would put the ArkType runtime into the first load), and keep schema-building modules (`shared/src/**/inputs.ts`, `item-types/fields.ts`) out of them.
- CSP in production (`backend/src/http/csp.ts`): no inline `<script>`/`<style>` (also not in `index.html`), no `eval`/`new Function`. ArkType never compiles at runtime here: `@ark/aot` precompiles every `type(...)` at build time (Vite plugin in the SPA, `scripts/build.ts` and the `bunfig.toml` preload in the backend).
- Styling: compose `layout.css` primitives and `utilities.css` roles; anything else gets a named block class in the area's CSS file (no inline styles except dynamic colours). Use the tokens (`--space-*`, `--text-*`, colours) instead of raw values. Breakpoints: 40rem and 48rem (and 64rem for wide layouts).
- Choices: `Combobox` for many options (`name` + `defaultValue` for plain forms), `MultiCombobox` for several, `SegmentedControl` for a few; no native `<select>`. Theme them via the CSS variables in `frontend/src/styles/app.css`.
- `Modal` is a native `<dialog>` in the top layer: whatever must show above it needs the top layer too (the toast region is a popover for that).
- Links to routes that don't exist yet fail typecheck: cast `to={"/x" as "/"}`.
- Non-GET requests with a foreign `Origin` get 403; send `Origin: <ORIGIN>` from curl.
- Validation is ArkType, precompiled by `@ark/aot`, which refuses what it can't compile statically. Check with `bun --bun ./node_modules/.bin/ark check src` in `frontend` (add `../packages/shared/src`) or `backend`. Rules it imposes:
  - Every module that creates a Type imports `shared/src/arktype.config` first (it makes undeclared keys get deleted).
  - Optional keys are `'key?': T`, not `T.optional()`. Morphs live inline in the definition, never in a helper that builds Types per call; compose a shared static Type instead (`nullIfEmpty` in `shared/src/items/inputs.ts`).
  - Constants used in a definition must not be handed to code the analyzer can't see (pass `[...X]` to `<For>`, Drizzle etc.).
  - Reading `.label`, `.message`, `.to`, `.select` (names of Type members) from a value it can't trace fails: annotate that identifier with its type.
  - Item attributes are checked by plain functions (`checkField` in `shared/src/item-types/fields.ts`), since their schema is user-defined at runtime.
  - The Vite plugin runs with `prune: false` (`frontend/ark.json`): pruning clashes with later transform plugins.
- Close the DB with `closeDb()`, never `$client.close()`. Long-running work watches the job `signal`.
- Don't edit `frontend/src/routeTree.gen.ts` or `packages/shared/src/paraglide/` (generated). Paraglide writes plain files there (`outputStructure: 'locale-modules'`) because the backend imports them without Vite.
