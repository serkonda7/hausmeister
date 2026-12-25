// "Einräumen": choose a place or container, then scan labels in a row; each scanned item is moved there at once.
// A scanned location label becomes the new target. An ISBN with several copies asks which one.
// Items are moved one after the other, in scan order, to the target chosen when they were scanned.
// Each move can be undone, unless the item came out of a container the caller cannot see.

import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound } from '@tanstack/solid-router'
import { goToLogin, isSignedOutError } from 'shared/src/error-text'
import { toIsbn13 } from 'shared/src/isbn'
import { normalizeIsbn } from 'shared/src/item-types/fields'
import { parseItemsError } from 'shared/src/items/errors'
import type { ItemDetail, ItemListRow, LocationDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { formatShortCode, shortCodeFromScan } from 'shared/src/short-code'
import { createSignal, For, Show } from 'solid-js'
import { createStore } from 'solid-js/store'
import {
	containerName,
	LocationPicker,
	type Placement,
	placementInput,
} from '~/components/items/location-picker'
import { ItemPageBreadcrumbs } from '~/components/items/page-breadcrumbs'
import { useRefreshItems } from '~/components/items/use-item-write'
import { CameraScanner, useScanSupport } from '~/components/scan/camera-scanner'
import { Button } from '~/components/ui/button'
import { PageHeader } from '~/components/ui/page-header'
import { Pill } from '~/components/ui/pill'
import { itemQuery, locationQuery, locationsQuery } from '~/lib/items/queries'
import { rpc } from '~/lib/rpc'
import { actionErrorText } from '~/lib/run-action'
import { id } from '~/lib/search-params'

const parseSearch = (raw: Record<string, unknown>): { loc?: string; container?: string } => ({
	loc: id(raw.loc),
	container: id(raw.container),
})

export const Route = createFileRoute('/_authed/items/place')({
	validateSearch: parseSearch,
	// Not items.write: moving needs `use` on the item, which a share can give to any reader.
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'items.read')) throw notFound()
	},
	loader: ({ context }) => context.queryClient.ensureQueryData(locationsQuery()),
	head: () => ({ meta: [{ title: `${m.place_scan_title()} · ${m.app_name()}` }] }),
	component: PlacePage,
})

type Target = { key: string; value: Placement; name: string }

type Entry = {
	uid: number
	/** The scanned code, normalized: the same thing scanned twice has the same code. */
	code: string
	label: string
	target: Target
	state: 'working' | 'moved' | 'there' | 'choose' | 'error' | 'undone'
	name?: string
	itemId?: string
	/** Of the item after the move. */
	version?: number
	from?: string
	/** Where undo puts the item back; absent if that was a hidden container. */
	previous?: Placement
	copies?: ItemListRow[]
	message?: string
}

const STATE_LABEL: Record<Entry['state'], () => string> = {
	working: m.shelf_state_working,
	moved: m.place_scan_state_moved,
	there: m.place_scan_state_there,
	choose: m.place_scan_state_choose,
	error: m.shelf_state_error,
	undone: m.shelf_state_undone,
}

const locationName = (l: LocationDetail) => [...l.path.map((p) => p.name), l.name].join(' › ')

const inHiddenContainer = (d: ItemDetail) =>
	!d.item.containerItemId && d.path.some((c) => c.kind === 'hidden')

const isAt = (d: ItemDetail, p: Placement) =>
	p.containerItemId
		? d.item.containerItemId === p.containerItemId
		: !d.item.containerItemId && !inHiddenContainer(d) && d.item.locationId === p.locationId

function placeName(d: ItemDetail) {
	if (d.item.containerItemId) return containerName(d)
	const chain = d.path.flatMap((c) => (c.kind === 'location' ? [c.name] : []))
	return chain.join(' › ') || m.item_no_location()
}

function PlacePage() {
	const search = Route.useSearch()
	const qc = useQueryClient()
	const refresh = useRefreshItems()
	const support = useScanSupport()
	const [place, setPlace] = createSignal<Placement>({
		locationId: search().container ? null : (search().loc ?? null),
		containerItemId: search().container ?? null,
	})
	const location = useQuery(() => ({
		...locationQuery(place().locationId ?? ''),
		enabled: !!place().locationId && !place().containerItemId,
	}))
	const container = useQuery(() => ({
		...itemQuery(place().containerItemId ?? ''),
		enabled: !!place().containerItemId,
	}))
	const chosen = () => !!(place().containerItemId || place().locationId)
	const failed = () => (place().containerItemId ? container.isError : location.isError)

	/** The target new scans go to; undefined until a real place or container is chosen and loaded. */
	function target(): Target | undefined {
		const value = place()
		if (value.containerItemId) {
			const d = container.isSuccess ? container.data : undefined
			if (d?.item.id !== value.containerItemId) return
			return { key: `item:${d.item.id}`, value, name: d.item.name }
		}
		const l = location.isSuccess ? location.data : undefined
		if (!l || l.id !== value.locationId) return
		return { key: `location:${l.id}`, value, name: locationName(l) }
	}

	const [entries, setEntries] = createStore<Entry[]>([])
	const [typed, setTyped] = createSignal('')
	const [notice, setNotice] = createSignal<string>()
	/** A code is being looked up. Scanning waits, so a location label applies to what follows it. */
	const [identifying, setIdentifying] = createSignal(false)
	let queue: Promise<void> = Promise.resolve()
	let lastUid = 0

	const moved = () => entries.filter((e) => e.state === 'moved').length
	const update = (uid: number, patch: Partial<Entry>) => setEntries((e) => e.uid === uid, patch)
	const remove = (uid: number) => setEntries((list) => list.filter((e) => e.uid !== uid))

	/** Shows a new entry on top; it replaces a failed or undone try of the same scan. */
	function prepend(e: Omit<Entry, 'uid'>) {
		const uid = ++lastUid
		setEntries((list) => [
			{ ...e, uid },
			...list.filter(
				(x) =>
					x.code !== e.code ||
					x.target.key !== e.target.key ||
					(x.state !== 'error' && x.state !== 'undone'),
			),
		])
		return uid
	}

	function failure(err: unknown) {
		if (isSignedOutError(err)) goToLogin()
		return actionErrorText(err)
	}

	function alreadyScanned() {
		setNotice(m.place_scan_already_scanned())
	}

	async function move(uid: number, itemId: string, to: Target) {
		update(uid, { itemId, state: 'working', message: undefined, copies: undefined })
		try {
			for (let retry = true; ; retry = false) {
				// Not from the cache: the version, place and rights must be current.
				const d = await rpc.items.get({ id: itemId })
				update(uid, { name: d.item.name })
				if (isAt(d, to.value)) {
					const earlier = entries.some(
						(e) =>
							e.uid !== uid &&
							e.itemId === itemId &&
							e.target.key === to.key &&
							e.state === 'moved',
					)
					if (earlier) {
						remove(uid)
						alreadyScanned()
					} else update(uid, { state: 'there' })
					return
				}
				if (!d.permissions.canUse) {
					update(uid, { state: 'error', message: m.items_error_forbidden() })
					return
				}
				try {
					const r = await rpc.items.move({
						id: itemId,
						version: d.item.version,
						...placementInput(to.value),
					})
					const hidden = inHiddenContainer(d)
					update(uid, {
						state: 'moved',
						version: r.version,
						from: hidden ? undefined : placeName(d),
						previous: hidden
							? undefined
							: {
									locationId: d.item.locationId,
									containerItemId: d.item.containerItemId,
								},
					})
					void refresh()
					return
				} catch (err) {
					if (!retry || parseItemsError(err).code !== 'VERSION_CONFLICT') throw err
				}
			}
		} catch (err) {
			update(uid, { state: 'error', message: failure(err) })
			void refresh()
		}
	}

	const enqueue = (job: () => Promise<void>) => {
		queue = queue.then(job)
	}

	/** `held`: from the camera, which reads a label again for as long as it is in view. */
	async function add(raw: string, held = false) {
		// Both are taken now: the target may change while this scan waits.
		const to = target()
		const value = raw.trim()
		if (!to || !value || identifying()) return
		const short = shortCodeFromScan(value)
		const code = short ?? toIsbn13(normalizeIsbn(value)) ?? value
		const latest = entries.find((e) => e.code === code)
		if (
			latest?.target.key === to.key &&
			(latest.state === 'working' ||
				latest.state === 'there' ||
				latest.state === 'choose' ||
				// An ISBN may stand for several copies: decided after the lookup.
				(latest.state === 'moved' && !!short))
		) {
			if (!held || latest !== entries[0]) alreadyScanned()
			return
		}
		setNotice(undefined)
		const entry = { code, label: short ? formatShortCode(short) : value, target: to }
		const fail = (message: string) => void prepend({ ...entry, state: 'error', message })
		setIdentifying(true)
		try {
			const found = await rpc.scan.lookup({ code: value })
			if (found.kind === 'location') {
				const l = await qc.fetchQuery(locationQuery(found.id))
				const name = locationName(l)
				if (to.value.locationId === l.id && !to.value.containerItemId) {
					setNotice(m.place_scan_target_same({ name }))
				} else {
					setPlace({ locationId: l.id, containerItemId: null })
					setNotice(m.place_scan_target_changed({ name }))
				}
			} else if (found.kind === 'item') {
				const uid = prepend({ ...entry, state: 'working' })
				enqueue(() => move(uid, found.id, to))
			} else {
				// A copy that was sold or given away cannot be put anywhere.
				const copies = found.items.filter((i) => !i.gone)
				const [only] = copies
				if (!only) fail(m.place_scan_no_copy())
				else if (copies.length > 1) prepend({ ...entry, state: 'choose', copies })
				else {
					// One copy: a repeat of the ISBN is the same item again.
					if (
						latest?.target.key === to.key &&
						latest.state === 'moved' &&
						latest.itemId === only.id
					)
						alreadyScanned()
					else {
						const uid = prepend({ ...entry, state: 'working' })
						enqueue(() => move(uid, only.id, to))
					}
				}
			}
		} catch (err) {
			fail(failure(err))
		} finally {
			setIdentifying(false)
		}
	}

	function choose(e: Entry, itemId: string) {
		const { uid, target: to } = e
		update(uid, { state: 'working', itemId, copies: undefined })
		enqueue(() => move(uid, itemId, to))
	}

	function undo(e: Entry) {
		const { uid, itemId, version, previous, target: to } = e
		if (!itemId || !version || !previous) return
		update(uid, { state: 'working', message: undefined })
		enqueue(async () => {
			const back = (v: number) =>
				rpc.items.move({ id: itemId, version: v, ...placementInput(previous) })
			try {
				try {
					await back(version)
				} catch (err) {
					if (parseItemsError(err).code !== 'VERSION_CONFLICT') throw err
					// Retry only if it was changed, not moved elsewhere in the meantime.
					const d = await rpc.items.get({ id: itemId })
					if (!isAt(d, to.value)) throw err
					await back(d.item.version)
				}
				update(uid, { state: 'undone' })
			} catch (err) {
				update(uid, { state: 'moved', message: failure(err) })
			}
			void refresh()
		})
	}

	return (
		<div class="stack gap-4">
			<ItemPageBreadcrumbs current={m.place_scan_title()} />
			<PageHeader title={m.place_scan_title()} description={m.place_scan_intro()} />

			<div class="inline-fields">
				<LocationPicker
					id="place-target"
					compact
					value={place()}
					onChange={(p) => {
						setNotice(undefined)
						setPlace(p)
					}}
					containerName={container.isSuccess ? container.data?.item.name : undefined}
				/>
			</div>
			<Show when={!chosen()}>
				<p class="hint">{m.place_scan_choose_target()}</p>
			</Show>
			<Show when={failed()}>
				<p role="alert" class="error-text">
					{m.place_scan_target_unavailable()}
				</p>
			</Show>
			<div aria-live="polite">
				<Show when={notice()}>{(text) => <p class="note">{text()}</p>}</Show>
			</div>
			{/* On a phone the camera pushes the list off the screen. The list itself is announced. */}
			<Show when={!notice() && entries[0]}>
				{(e) => (
					<p class="note break" aria-hidden="true">
						{m.place_scan_latest({
							name: e().name ?? e().label,
							state: STATE_LABEL[e().state](),
						})}
					</p>
				)}
			</Show>

			<Show when={chosen() && !failed() && support() === 'yes'}>
				<CameraScanner
					paused={!target() || identifying()}
					onCode={(raw) => void add(raw, true)}
				/>
			</Show>
			<Show when={support() === 'no'}>
				<p class="note">{m.scan_unsupported()}</p>
			</Show>
			<form
				class="page-section inline-fields"
				noValidate
				onSubmit={(e) => {
					e.preventDefault()
					void add(typed())
					setTyped('')
				}}
			>
				<div class="stack">
					<label for="place-code" class="label-text">
						{m.scan_code_label()}
					</label>
					<div class="row">
						<input
							id="place-code"
							class="input mono"
							autocomplete="off"
							autocapitalize="characters"
							spellcheck={false}
							value={typed()}
							disabled={!target()}
							onInput={(e) => setTyped(e.currentTarget.value)}
						/>
						<Button type="submit" disabled={!target() || identifying()}>
							{m.place_scan_add()}
						</Button>
					</div>
				</div>
			</form>

			<section class="page-section" aria-labelledby="place-list-h">
				<h2 id="place-list-h" class="section-title">
					{m.place_scan_list({ count: moved() })}
				</h2>
				<Show when={!entries.length}>
					<p class="hint">{m.place_scan_list_empty()}</p>
				</Show>
				<ul class="stack" aria-live="polite">
					<For each={entries}>
						{(e: Entry) => (
							<li class="stack list-row gap-1" data-testid="place-entry">
								<div class="cluster">
									<span class="grow break">
										<Show
											when={e.itemId && e.name}
											fallback={<span class="mono">{e.label}</span>}
										>
											<Link
												to="/items/$itemId"
												params={{ itemId: e.itemId ?? '' }}
												class="medium hover-link"
											>
												{e.name}
											</Link>
										</Show>
									</span>
									<Pill
										variant={e.state === 'moved' ? 'accent' : 'neutral'}
										tone={e.state === 'error' ? 'destructive' : undefined}
									>
										{STATE_LABEL[e.state]()}
									</Pill>
								</div>
								<p class="small break">
									<Show
										when={e.state === 'moved' && e.from}
										fallback={m.place_scan_to({ to: e.target.name })}
									>
										{m.place_scan_from_to({
											from: e.from ?? '',
											to: e.target.name,
										})}
									</Show>
								</p>
								<Show when={e.message}>
									<p class="error-text">{e.message}</p>
								</Show>
								<Show when={e.state === 'choose'}>
									<p class="small">{m.place_scan_which_copy()}</p>
									<ul class="cluster">
										<For each={e.copies}>
											{(copy) => (
												<li>
													<Button
														size="sm"
														variant="outline"
														onClick={() => choose(e, copy.id)}
													>
														{[
															copy.name,
															copy.shortCode &&
																formatShortCode(copy.shortCode),
															copy.locationName,
														]
															.filter(Boolean)
															.join(' · ')}
													</Button>
												</li>
											)}
										</For>
									</ul>
								</Show>
								<Show when={e.state === 'moved' && e.previous}>
									<div class="cluster">
										<Button size="sm" variant="ghost" onClick={() => undo(e)}>
											{m.shelf_undo()}
										</Button>
									</div>
								</Show>
							</li>
						)}
					</For>
				</ul>
			</section>
		</div>
	)
}
