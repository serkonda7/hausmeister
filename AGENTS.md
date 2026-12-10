# Agent briefing

Hausmeister: self-hosted family asset manager. Bun, Solid SPA (Vite, TanStack Router + Query) talking to a Hono server through a typed RPC layer, SQLite via `bun:sqlite` + Drizzle, Better Auth, plain CSS + `@serkonda7/solid-components`, Paraglide (German only). Add dependencies only on purpose, pinned: `bun add --exact` in the workspace that imports them; versions shared by several workspaces go in the root `catalog` (`"catalog:"`).

## Commands
From the root: `bun run dev` · `build` · `lint` (writes fixes) · `check` (lint + typecheck everything; run before finishing) · `db:generate` (after schema edits) · `gen` (route tree + Paraglide) · `create-admin-invite`. No automated tests. `dev` serves Vite on :3000, proxying `/api`, `/files`, `/health` to the backend on :3001.

## Finding code
Use CodeGraph before grepping: the `codegraph_explore` MCP tool or `codegraph explore "<query>"`.

## Layout
Bun workspaces. `shared` imports backend types via a tsconfig `paths` mapping, not a dependency (Turborepo rejects cycles).
- `frontend/src/`: the SPA (`~/`). Imports `shared/src/…`, and only types from `backend/src/…`. File routes (pages only) in `routes/`, login-only under `_authed/`. Navigation in `lib/nav.ts`, admin sections in `lib/admin-sections.ts`.
- `backend/src/`: `server.ts` is the entry, `app.ts` the Hono app with every HTTP route (`/api/auth`, `/api/v1/*`, `/files/:id`, `/health`). Relative imports only.
- `packages/shared/src/`: code both sides need (ArkType inputs, output types, constants, error texts) and the generated `paraglide/`. Relative imports only.
- Per feature: `backend/src/<feature>/service.ts` (logic, takes `db, ctx`) + `rpc.ts` (procedures, registered in `backend/src/rpc/router.ts`); `frontend/src/lib/<feature>/` (`queries.ts`, labels, forms); `packages/shared/src/<feature>/`. Special dirs: `auth/`, `authz/`, `jobs/`, `http/` (CSRF, CSP, errors, static files).
- `frontend/src/components/ui/`: primitives. Icons: `@tabler/icons-solidjs`, added in `ui/icons.tsx` as plain named imports; `iconOf(name)` for `icon` props. Import the local wrappers `modal`, `combobox`, `pill`, `search-bar`, `color-input` instead of the package; `SegmentedControl`, `NavSidebar` come straight from it. Docs: `frontend/node_modules/@serkonda7/solid-components/docs.md`.
- `frontend/src/styles/`: cascade layers; `app.css` holds tokens and layer order, `layout.css` the layout primitives (`stack`, `cluster`, `row`, `split`, `columns`, `gap-*`), `utilities.css` text roles (`hint`, `fine-print`, `label-text`, `page-title`, `link`, …), `ui.css` primitives, other files one per area.

## Rules
- English code and comments. Every user-facing string goes in `packages/shared/messages/de.json` (`m.key()` from `shared/src/paraglide/messages`), never inline.
- Server API = procedures: `procedure({ input, roles }, ({ ctx, data, c }) => …)` in the feature's `rpc.ts`, added to `backend/src/rpc/router.ts`, called as `rpc.<namespace>.<name>(input)` (`frontend/src/lib/rpc.ts`). They require a session unless `public: true` (invite page only). Plain HTTP routes in `app.ts` use `requireAuth(...roles)` and `c.var.ctx`. Admin section routes call `guardSection` in `beforeLoad`.
- **Authorization lives only in `backend/src/authz`.** Lists and search AND `visibleItemsWhere(ctx)` into SQL; never filter items in JS. Load one item with `loadItemForCtx`/`requireItemForCtx`. Never return a raw row: use `serializeItem`/`serializeItemsForCtx` (drops price and receipts below `edit`). Invisible items answer **404, never 403**.
- Errors: throw codes (`ItemsError("CODE")`, `HttpError(409, "CODE")`) and map them to German in `packages/shared/src/items/errors.ts` / `error-text.ts`. Call procedures from the UI through `runAction`. Unknown errors become 500 `INTERNAL`. Dates, Maps and Sets survive the wire.
- Item writes pass the `version` they read (`VERSION_CONFLICT` → reload).
- Writing items outside their modules: call `reindexItems(tx, ids)` and keep `items.name_sort` in sync. Quantity changes go through `recordStockChange`. Notifications via `notify(tx, …)` in the writer's transaction; new kinds in `packages/shared/src/notifications.ts`.
- Never delete attachment files yourself (`enqueueBlobGc` or the nightly sweep). Job handlers must be idempotent and long-running work watches the job `signal`.
- Schema: edit `backend/src/db/schema.ts`, run `bun run db:generate`, commit `backend/drizzle/*`. Ids `$defaultFn(Bun.randomUUIDv7)`, timestamps `timestamp_ms`. `bun:sqlite` is synchronous: `.all()/.get()/.run()`, `db.transaction` takes a sync callback. Close the DB with `closeDb()`, never `$client.close()`.
- Users come only from invites; admin changes go through `backend/src/admin/users.ts` (guards: last admin, self-disable).

## Gotchas
- The root `beforeLoad` fetches the session before any page loads: keep it cheap.
- Solid Query data is a store proxy: `unwrap` it before `structuredClone` or code that copies it.
- Loaders: start every query the page reads with `ensureQueryData` (or `void prefetchQuery`) at once, or the page suspends for a second round trip. Query options live in `frontend/src/lib/**/queries.ts`, not in components.
- A route's `validateSearch`, `beforeLoad` and their imports land in the entry chunk: parse search params with `frontend/src/lib/search-params.ts`, not ArkType, and keep `shared/src/**/inputs.ts` and `item-types/fields.ts` out of them.
- Production CSP: no inline `<script>`/`<style>` (also not in `index.html`), no `eval`/`new Function`.
- Styling: compose `layout.css` primitives and `utilities.css` roles; anything else gets a named block class in the area's CSS file. No inline styles except dynamic colours. Use tokens (`--space-*`, `--text-*`, colours), not raw values. Breakpoints: 40rem, 48rem, 64rem (wide).
- Choices: `Combobox` for many options (`name` + `defaultValue` in plain forms), `MultiCombobox` for several, `SegmentedControl` for a few; no native `<select>`.
- `Modal` is a native `<dialog>` in the top layer: anything shown above it needs the top layer too (the toast region is a popover).
- Links to routes that don't exist yet fail typecheck: cast `to={"/x" as "/"}`.
- Non-GET requests with a foreign `Origin` get 403; send `Origin: <ORIGIN>` from curl.
- ArkType is precompiled by `@ark/aot`, which rejects what it can't compile statically. Check with `bun --bun ./node_modules/.bin/ark check src` in `frontend` (add `../packages/shared/src`) or `backend`.
  - Every module that creates a Type imports `shared/src/arktype.config` first.
  - Optional keys are `'key?': T`, not `T.optional()`. Morphs go inline, never in a helper that builds Types per call; compose a shared static Type instead (`nullIfEmpty` in `shared/src/items/inputs.ts`).
  - Constants used in a definition must not be handed to code the analyzer can't see: pass copies (`[...X]`) to `<For>`, Drizzle etc.
  - Reading `.label`, `.message`, `.to`, `.select` from an untraceable value fails: annotate the identifier's type.
  - Item attributes are user-defined at runtime and checked by `checkField` in `shared/src/item-types/fields.ts`, not ArkType.
- Don't edit generated `frontend/src/routeTree.gen.ts` or `packages/shared/src/paraglide/`.
