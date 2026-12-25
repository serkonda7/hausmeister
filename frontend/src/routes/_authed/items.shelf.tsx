// Shelf mode: scan books in a row; each ISBN becomes a filled-in item of the chosen type, at the chosen place and owner.
// Books already in the inventory are flagged instead of added twice ("add anyway" is one tap); a book the libraries don't know, or that misses a required field, gets a link to quick add with the ISBN prefilled.
// Each new book can be undone.
// Items are created one after the other, in scan order.

import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound } from '@tanstack/solid-router'
import { toIsbn13 } from 'shared/src/isbn'
import { activeFields, type FieldDefinition, normalizeIsbn } from 'shared/src/item-types/fields'
import { flattenTree } from 'shared/src/item-types/tree'
import { parseItemsError } from 'shared/src/items/errors'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createSignal, For, Show } from 'solid-js'
import { createStore } from 'solid-js/store'
import { typeOptions } from '~/components/item-types/type-options'
import { LocationPicker, type Placement, placementInput } from '~/components/items/location-picker'
import { OwnerSelect, type OwnerValue } from '~/components/items/owner-picker'
import { ItemPageBreadcrumbs } from '~/components/items/page-breadcrumbs'
import { CameraScanner, useScanSupport } from '~/components/scan/camera-scanner'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { PageHeader } from '~/components/ui/page-header'
import { Pill } from '~/components/ui/pill'
import { itemTypeQuery, itemTypesQuery } from '~/lib/item-types/queries'
import { locationsQuery, principalsQuery } from '~/lib/items/queries'
import { rpc } from '~/lib/rpc'
import { actionErrorText } from '~/lib/run-action'
import { id } from '~/lib/search-params'

const parseSearch = (raw: Record<string, unknown>): { type?: string; loc?: string } => ({
	type: id(raw.type),
	loc: id(raw.loc),
})

export const Route = createFileRoute('/_authed/items/shelf')({
	validateSearch: parseSearch,
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'items.write')) throw notFound()
	},
	loader: ({ context }) =>
		Promise.all([
			context.queryClient.ensureQueryData(itemTypesQuery(false)),
			context.queryClient.ensureQueryData(locationsQuery()),
			context.queryClient.ensureQueryData(principalsQuery()),
		]),
	head: () => ({ meta: [{ title: `${m.shelf_title()} · ${m.app_name()}` }] }),
	component: ShelfPage,
})

type Entry = {
	isbn: string
	state: 'working' | 'created' | 'exists' | 'needs_input' | 'error' | 'undone'
	title?: string
	itemId?: string
	version?: number
	existing?: { id: string; name: string }[]
	message?: string
}

function ShelfPage() {
	const ctx = Route.useRouteContext()
	const search = Route.useSearch()
	const qc = useQueryClient()
	const support = useScanSupport()
	const types = useQuery(() => itemTypesQuery(false))
	const candidates = flattenTree(types.data ?? []).filter((t) => t.hasIsbn)
	const [typeId, setTypeId] = createSignal(
		search().type ?? (candidates.length === 1 ? candidates[0]!.id : ''),
	)
	const type = useQuery(() => ({ ...itemTypeQuery(typeId()), enabled: !!typeId() }))
	const hasIsbn = () =>
		activeFields(type.data?.effectiveFields ?? []).some(
			(f: FieldDefinition) => f.kind === 'isbn',
		)
	const [owner, setOwner] = createSignal<OwnerValue>({
		ownerKind: 'user',
		ownerId: ctx().user.id,
	})
	const [place, setPlace] = createSignal<Placement>({
		locationId: search().loc ?? null,
		containerItemId: null,
	})
	const [entries, setEntries] = createStore<Entry[]>([])
	const [typed, setTyped] = createSignal('')
	const [notice, setNotice] = createSignal<string>()
	let queue: Promise<void> = Promise.resolve()

	const created = () => entries.filter((e) => e.state === 'created').length
	const update = (isbn: string, patch: Partial<Entry>) =>
		setEntries((e) => e.isbn === isbn, patch)

	async function create(isbn: string, force: boolean) {
		const tid = typeId()
		update(isbn, { state: 'working', message: undefined })
		try {
			if (!force) {
				const found = await rpc.scan.lookup({ code: isbn })
				// A copy that was sold or given away does not count.
				const owned = found.kind === 'matches' ? found.items.filter((i) => !i.gone) : []
				if (owned.length) {
					update(isbn, {
						state: 'exists',
						existing: owned.map((i) => ({ id: i.id, name: i.name })),
					})
					return
				}
			}
			const book = await rpc.isbn.lookup({ isbn, typeId: tid })
			if (book.status !== 'found') {
				update(isbn, {
					state: 'needs_input',
					message:
						book.status === 'not_found' ? m.isbn_not_found() : m.isbn_unavailable(),
				})
				return
			}
			update(isbn, { title: book.name })
			const r = await rpc.items.create({
				typeId: tid,
				name: book.name,
				attributes: book.attributes,
				owner: owner(),
				...placementInput(place()),
			})
			update(isbn, { state: 'created', itemId: r.id, version: r.version })
			void qc.invalidateQueries({ queryKey: ['items'] })
		} catch (err) {
			const code = parseItemsError(err).code
			update(isbn, {
				state: code === 'ATTRIBUTES_INVALID' ? 'needs_input' : 'error',
				message:
					code === 'ATTRIBUTES_INVALID' ? m.shelf_missing_fields() : actionErrorText(err),
			})
		}
	}

	function add(raw: string) {
		const isbn = toIsbn13(normalizeIsbn(raw))
		if (!isbn) {
			setNotice(m.shelf_not_isbn({ code: raw.trim() }))
			return
		}
		if (entries.some((e) => e.isbn === isbn && e.state !== 'undone')) {
			setNotice(m.shelf_already_scanned())
			return
		}
		setNotice(undefined)
		setEntries((list) => [{ isbn, state: 'working' }, ...list.filter((e) => e.isbn !== isbn)])
		queue = queue.then(() => create(isbn, false))
	}

	async function undo(e: Entry) {
		if (!e.itemId || !e.version) return
		try {
			await rpc.items.delete({ id: e.itemId, version: e.version })
			update(e.isbn, { state: 'undone' })
			void qc.invalidateQueries({ queryKey: ['items'] })
		} catch (err) {
			update(e.isbn, { message: actionErrorText(err) })
		}
	}

	const ready = () => !!typeId() && hasIsbn()

	return (
		<div class="stack gap-4">
			<ItemPageBreadcrumbs current={m.shelf_title()} />
			<PageHeader title={m.shelf_title()} description={m.shelf_intro()} />

			<div class="stack gap-4">
				<div class="columns">
					<div class="stack">
						<label for="shelf-type" class="label-text">
							{m.item_field_type()}
						</label>
						<Combobox
							id="shelf-type"
							value={typeId()}
							options={typeOptions(types.data ?? [])}
							onChange={(v) => v && setTypeId(v)}
						/>
						<Show when={type.data && !hasIsbn()}>
							<p class="error-text">{m.shelf_type_no_isbn()}</p>
						</Show>
					</div>
					<div class="stack">
						<label for="shelf-owner" class="label-text">
							{m.item_field_owner()}
						</label>
						<OwnerSelect
							id="shelf-owner"
							user={ctx().user}
							value={owner()}
							onChange={setOwner}
						/>
					</div>
				</div>
				<LocationPicker id="shelf-place" value={place()} onChange={setPlace} />
			</div>

			<Show when={ready() && support() === 'yes'}>
				<CameraScanner paused={false} onCode={add} />
			</Show>
			<form
				class="page-section"
				noValidate
				onSubmit={(e) => {
					e.preventDefault()
					add(typed())
					setTyped('')
				}}
			>
				<label for="shelf-isbn" class="label-text">
					{m.shelf_typed_label()}
				</label>
				<div class="row">
					<input
						id="shelf-isbn"
						class="input mono"
						inputmode="numeric"
						autocomplete="off"
						value={typed()}
						disabled={!ready()}
						onInput={(e) => setTyped(e.currentTarget.value)}
					/>
					<Button type="submit" disabled={!ready()}>
						{m.shelf_add()}
					</Button>
				</div>
			</form>
			<Show when={notice()}>
				<p role="status" class="error-text">
					{notice()}
				</p>
			</Show>

			<section class="page-section" aria-labelledby="shelf-list-h">
				<h2 id="shelf-list-h" class="section-title">
					{m.shelf_list({ count: created() })}
				</h2>
				<Show when={entries.length} fallback={<p class="hint">{m.shelf_list_empty()}</p>}>
					<ul class="stack" aria-live="polite">
						<For each={entries}>
							{(e: Entry) => (
								<li class="stack list-row gap-1" data-testid="shelf-entry">
									<div class="cluster">
										<span class="grow break">
											<Show
												when={e.itemId && e.state === 'created'}
												fallback={<span>{e.title ?? e.isbn}</span>}
											>
												<Link
													to="/items/$itemId"
													params={{ itemId: e.itemId ?? '' }}
													class="medium hover-link"
												>
													{e.title}
												</Link>
											</Show>
										</span>
										<Pill
											variant={e.state === 'created' ? 'accent' : 'neutral'}
											tone={
												e.state === 'created' ||
												e.state === 'working' ||
												e.state === 'undone'
													? undefined
													: 'destructive'
											}
										>
											{{
												working: m.shelf_state_working,
												created: m.shelf_state_created,
												exists: m.shelf_state_exists,
												needs_input: m.shelf_state_needs_input,
												error: m.shelf_state_error,
												undone: m.shelf_state_undone,
											}[e.state]()}
										</Pill>
									</div>
									<span class="mono fine-print">{e.isbn}</span>
									<Show when={e.message}>
										<p class="hint">{e.message}</p>
									</Show>
									<Show when={e.state === 'exists'}>
										<p class="small">
											{m.shelf_exists_as()}{' '}
											<For each={e.existing}>
												{(x, i) => (
													<>
														{i() > 0 ? ', ' : ''}
														<Link
															to="/items/$itemId"
															params={{ itemId: x.id }}
															class="link"
														>
															{x.name}
														</Link>
													</>
												)}
											</For>
										</p>
									</Show>
									<div class="cluster">
										<Show when={e.state === 'exists'}>
											<Button
												size="sm"
												variant="outline"
												onClick={() => {
													queue = queue.then(() => create(e.isbn, true))
												}}
											>
												{m.shelf_add_anyway()}
											</Button>
										</Show>
										<Show
											when={e.state === 'needs_input' || e.state === 'error'}
										>
											<Link
												to="/items/new"
												search={{
													type: typeId(),
													isbn: e.isbn,
													...(place().locationId
														? { loc: place().locationId ?? undefined }
														: {}),
												}}
												class="link small"
											>
												{m.shelf_open_quick_add()}
											</Link>
										</Show>
										<Show when={e.state === 'created'}>
											<Button
												size="sm"
												variant="ghost"
												onClick={() => void undo(e)}
											>
												{m.shelf_undo()}
											</Button>
										</Show>
									</div>
								</li>
							)}
						</For>
					</ul>
				</Show>
			</section>
		</div>
	)
}
