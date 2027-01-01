# Hausmeister
Self-hosted family asset manager. Bun workspaces, Solid SPA, Hono RPC, Drizzle on SQLite, Better Auth.

## Working style
- Judge pushback on the merits: defend sound reasoning, investigate if unsure, name the exact mistake if wrong.
- Work around obstacles within scope. Stop only for my instructions, a policy or a real technical dependency.

## Workflow
- Search with `codegraph explore "<query>"` or `codegraph_explore` before grep.
- Pin dependencies with `bun add --exact` in the importing workspace; share versions via the root `catalog:`.
- `bun run dev` (root): Vite :3000, backend :3001, OCR worker :3002. `bun run gen` regenerates routes and Paraglide; never edit `frontend/src/routeTree.gen.ts` or `packages/shared/src/paraglide/`.
- **Run `bun run lint:ci` and `bun run typecheck` before finishing.** `bun run lint` writes fixes.
- `bun run test` runs the backend and browser tests (installed Chrome/Chromium, Playwright's headless shell, or `BUN_CHROME_PATH`). Smoke-test other changes and report gaps; check UI at narrow and wide widths if a browser is available.

## API and security
- Feature logic: `backend/src/<feature>/service.ts` (`db, ctx`). Frontend and shared import backend types only.
- Procedures: `procedure({ input, needs }, ({ ctx, data, c }) => …)` in the feature's `rpc.ts`, registered in `backend/src/rpc/router.ts`, called as `rpc.<namespace>.<name>(input)`. `public: true` only for invite and share pages. Plain routes in `app.ts` use `requireAuth()` and `c.var.ctx`. Admin section routes call `guardSection` in `beforeLoad`.
- Roles are admin-editable rows; only `admin` is fixed. Never compare role ids or names: use `can(user, action)` (`packages/shared/src/roles/rights.ts`) or `requireCan(ctx, action)`.
- **Authorization lives only in `backend/src/authz`.** Lists and search AND `visibleItemsWhere(ctx)` into SQL; never filter items in JS. Load single items with `loadItemForCtx`/`requireItemForCtx`. Return items only through `serializeItem`/`serializeItemsForCtx` (drops price and receipts below `edit`). Invisible items answer **404, never 403**.
- MCP tools (`backend/src/mcp/tools/`) call the same services as the procedures: no deleting, sharing or admin. Mark changes `write: true`. Inputs are plain objects; anything a model can't infer goes into `description` and `hints`.
- Users come only from invites; admin changes go through `backend/src/admin/users.ts` (guards last admin and self-disable).
- Production CSP: no inline `<script>`/`<style>` (also in `index.html`), no `eval`/`new Function`.
- Non-GET requests with a foreign `Origin` get 403; send `Origin: <ORIGIN>` from curl.
- Throw error codes (`ItemsError("CODE")`, `HttpError(409, "CODE")`) and map them to German in `packages/shared/src/items/errors.ts` / `error-text.ts`. UI calls go through `runAction`.

## Data and jobs
- Item writes pass the `version` they read (`VERSION_CONFLICT` → reload).
- Writing items outside their modules: call `reindexItems(tx, ids)` and sync `items.name_sort`. Quantity changes go through `recordStockChange`. Call `notify(tx, …)` in the writer's transaction; new kinds in `packages/shared/src/notifications.ts`.
- Never delete attachment files yourself (`enqueueBlobGc` or the nightly sweep).
- Job handlers are idempotent; long ones watch the job `signal`. Test retries and applicable cancellation with disposable data.
- After editing `backend/src/db/schema.ts`, run `bun run db:generate`, verify the migration on disposable SQLite with representative data and commit `backend/drizzle/*`.
- Use `$defaultFn(Bun.randomUUIDv7)` and `timestamp_ms`. SQLite queries and transaction callbacks are synchronous. Close with `closeDb()`, never `$client.close()`.

## Frontend
- Pages live in `frontend/src/routes/`, login-only under `_authed/`.
- `validateSearch`, `beforeLoad` and their imports enter the initial bundle: use `~/lib/search-params.ts`; keep out ArkType, shared `inputs.ts` and `item-types/fields.ts`.
- Queries: `~/lib/<feature>/queries.ts`. Loaders start all page queries together (`ensureQueryData` or `void prefetchQuery`). `unwrap` Solid Query data before copying.
- UI text: `packages/shared/messages/de.json`, used as `m.key()` from `shared/src/paraglide/messages`.

## Design
- Reuse existing components and page patterns first.
- Style with `app.css` tokens, `layout.css` primitives and `utilities.css` roles. Inline styles only for dynamic colours. Breakpoints: 40rem, 48rem, 64rem.
- Accent is for primary actions, selection and links; `destructive` for errors and deletion. Never convey state by colour alone.
- One filled button per view or dialog, the rest `outline` or `ghost`. Size controls with `--control-height` (44px on touch).
- Labels sit beside their inputs, also on phones (except solid-components filter forms, which stack them up to 640px); controls align in one column with hints and errors underneath. Use `.inline-fields` for labelled stacks.
- Use `~/components/ui/` for modal, combobox, pill, search-bar and color-input; `@serkonda7/solid-components` for `SegmentedControl`, `NavSidebar`, `DataTable` and `DropdownMenu` (trigger class: `buttonVariants`). Filters: `~/components/ui/filter-table` for tables, otherwise `createFilters` with `FilterSearch`, `FilterDialog` and `FilterPills`, texts from `FILTER_LABELS`. Register Tabler icons in `ui/icons.tsx`, use `iconOf(name)`.
- Choices: `SegmentedControl` for a few, `Combobox` for many (`name` + `defaultValue` in plain forms), `MultiCombobox` for several; no native `<select>`.
- Overlays above `Modal` also need the browser top layer.

## Hints
- Only for what label and control cannot show: format, limits, consequences, visibility. Try a clearer label first; never restate it.
- One short German sentence, informal "du", with an example where useful ("z. B. 80 cm"). Never hide needed information in a tooltip or placeholder.
- Use `FormRow`'s `hint` and `error`; elsewhere `.hint` linked by `aria-describedby`.
- Errors say what to fix; empty states name the next step if there is one.

## ArkType AOT
- Before writing Types or passing schema constants around, read `docs/arktype.md`.
- Check with `bun --bun ./node_modules/.bin/ark check src` in backend or frontend (append `../packages/shared/src` in frontend).
- Validate runtime item attributes with `checkField` in `shared/src/item-types/fields.ts`.
