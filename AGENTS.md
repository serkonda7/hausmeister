# Hausmeister
Self-hosted family asset manager. Bun workspaces, Solid SPA, Hono RPC, Drizzle on SQLite, Better Auth.

## Working style
- When I push back, judge on the merits.
  Defend your reasoning if it holds, investigate if unsure, name exact mistake if wrong.
- If you hit obstacle, change approach inside the task scope, keep going.
  Stop only for my instructions, a policy, or real technical dependency.
- On long runs, post short progress update every ~60 seconds,
  at natural break, then continue.

## Workflow

- Search with `codegraph explore "<query>"` or `codegraph_explore` before grep.
- Pin dependencies with `bun add --exact` in the importing workspace. Share versions via the root catalog (`catalog:`).
- Run `bun run dev` from the root (Vite :3000, backend :3001, OCR worker :3002). `bun run gen` regenerates routes and Paraglide. Never edit `frontend/src/routeTree.gen.ts` or `packages/shared/src/paraglide/`.
- **Run `bun run lint:ci` and `bun run typecheck` before finishing.** `bun run lint` writes fixes.
- `bun run test` runs the few browser tests in `frontend/tests` (needs Chrome or Chromium, `BUN_CHROME_PATH` overrides the path). Otherwise reproduce or smoke-test changed behavior and report gaps. Inspect UI changes at narrow and wide widths when browser access is available.

## API and security

- Put feature logic in `backend/src/<feature>/service.ts` (`db, ctx`). Frontend and shared import backend types only. Keep shared's tsconfig path mapping to avoid a dependency cycle.
- Server API = procedures: `procedure({ input, needs }, ({ ctx, data, c }) => …)` in the feature's `rpc.ts`, added to `backend/src/rpc/router.ts`, called as `rpc.<namespace>.<name>(input)` (`frontend/src/lib/rpc.ts`). They require a session unless `public: true` (invite and share pages only). Plain HTTP routes in `app.ts` use `requireAuth()` and `c.var.ctx`. Admin section routes call `guardSection` in `beforeLoad`.
- Roles are rows in the `roles` table that admins edit. Never compare role ids or names: ask `can(user, action)` (`packages/shared/src/roles/rights.ts`, both ends) or `requireCan(ctx, action)`. Only `admin` is fixed.
- **Authorization lives only in `backend/src/authz`.** Lists and search AND `visibleItemsWhere(ctx)` into SQL; never filter items in JS. Load one item with `loadItemForCtx`/`requireItemForCtx`. Never return a raw row: use `serializeItem`/`serializeItemsForCtx` (drops price and receipts below `edit`). Invisible items answer **404, never 403**.
- Users come only from invites; admin changes go through `backend/src/admin/users.ts` (guards: last admin, self-disable).
- Production CSP: no inline `<script>`/`<style>` (also not in `index.html`), no `eval`/`new Function`.
- Non-GET requests with a foreign `Origin` get 403; send `Origin: <ORIGIN>` from curl.
- Errors: throw codes (`ItemsError("CODE")`, `HttpError(409, "CODE")`) and map them to German in `packages/shared/src/items/errors.ts` / `error-text.ts`. Call procedures from the UI through `runAction`. Unknown errors become 500 `INTERNAL`. Dates, Maps and Sets survive the wire.

## Data and jobs

- Item writes pass the `version` they read (`VERSION_CONFLICT` → reload).
- Writing items outside their modules: call `reindexItems(tx, ids)` and keep `items.name_sort` in sync. Quantity changes go through `recordStockChange`. Notifications via `notify(tx, …)` in the writer's transaction; new kinds in `packages/shared/src/notifications.ts`.
- Never delete attachment files yourself (`enqueueBlobGc` or the nightly sweep). Job handlers must be idempotent and long-running work watches the job `signal`.
- Test job retries and applicable cancellation with disposable data.
- After editing `backend/src/db/schema.ts`, run `bun run db:generate`. Verify migrations on disposable SQLite with representative existing data. Commit `backend/drizzle/*`.
- Use `$defaultFn(Bun.randomUUIDv7)` and `timestamp_ms`. SQLite queries and transaction callbacks are synchronous. Close with `closeDb()`, never `$client.close()`.

## Frontend

- Place labels beside their inputs on the same row, including on phones. Align controls in a consistent column and put hints and errors underneath the control. Use `.inline-fields` for forms built with labelled stacks.
- Keep pages in `frontend/src/routes/`, login-only under `_authed/`. Keep the root session lookup cheap.
- `validateSearch`, `beforeLoad` and their imports enter the initial bundle. Use `~/lib/search-params.ts`. Exclude ArkType, shared `inputs.ts` and `item-types/fields.ts`.
- Define queries in `~/lib/<feature>/queries.ts`. Start all page queries together in loaders with `ensureQueryData` or `void prefetchQuery`. `unwrap` Solid Query data before copying.
- Put all UI text in `packages/shared/messages/de.json` and use `m.key()` from `shared/src/paraglide/messages`.
- Use local `~/components/ui/` wrappers for modal, combobox, pill, search-bar and color-input. Import `SegmentedControl`, `NavSidebar`, `DataTable` and `DropdownMenu` (trigger class: `buttonVariants`) from `@serkonda7/solid-components`. Register Tabler icons in `ui/icons.tsx` and use `iconOf(name)`.
- Choices: `Combobox` for many options (`name` + `defaultValue` in plain forms), `MultiCombobox` for several, prefer `SegmentedControl` for a few; no native `<select>`.
- Overlays above `Modal` also need the browser top layer.
- Use `app.css` tokens, `layout.css` primitives and `utilities.css` roles. Inline styles only for dynamic colours. Breakpoints are 40rem, 48rem and 64rem.

## ArkType AOT

Run `bun --bun ./node_modules/.bin/ark check src` in backend or frontend (append `../packages/shared/src` in frontend).

- Import `shared/src/arktype.config` first in Type definitions. Use `'key?': T`, inline morphs and static Types.
- Pass copies of schema constants to opaque code like Drizzle and `<For>`. Annotate untraceable values before accessing `.label`, `.message`, `.to` or `.select`.
- Validate runtime item attributes with `checkField` in `shared/src/item-types/fields.ts`.
