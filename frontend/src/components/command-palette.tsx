// Command palette (Ctrl+K / ⌘K, or the top-bar button), after conex: one input that jumps to pages,
// add forms and what is in the app. Pages (lib/palette/commands.ts) and filtered item lists
// (lib/palette/filters.ts) are matched here, items and sites also by the server, debounced.
// Tab completes a partly typed filter, shown greyed out behind the cursor.
import { useQuery } from '@tanstack/solid-query'
import { useNavigate, useRouter } from '@tanstack/solid-router'
import type { SessionUser } from 'backend/src/auth/rpc'
import type { LocationNode } from 'shared/src/items/types'
import { normalizeSearchText } from 'shared/src/normalize'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import {
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	on,
	onCleanup,
	onMount,
	Show,
} from 'solid-js'
import { createEntryList } from '~/components/sites/entry-list'
import { isPin } from '~/components/sites/map-text'
import { formatCoordinates, searchedCoordinates } from '~/components/sites/position-parse'
import { Icon } from '~/components/ui/icons'
import { Modal } from '~/components/ui/modal'
import type { Area } from '~/lib/area'
import { DEFAULT_ENTRY_SORT, filterEntries, sortEntries } from '~/lib/bibliography/entry-list'
import { bibliographyQuery } from '~/lib/bibliography/queries'
import { itemTypesQuery } from '~/lib/item-types/queries'
import { LOCATION_KIND_ICONS } from '~/lib/items/labels'
import { locationsQuery, tagsQuery } from '~/lib/items/queries'
import { commandGroups, exampleGroup, isAddQuery } from '~/lib/palette/commands'
import { completeQuery, facetSearch, filterFacets, suggestFilters } from '~/lib/palette/filters'
import type { PaletteGroup, PaletteItem } from '~/lib/palette/types'
import { rpc } from '~/lib/rpc'
import { SITE_CATEGORY_ICONS } from '~/lib/sites/labels'
import { steadyData } from '~/lib/steady-data'

/** Delay after the last keystroke before the server is searched. */
const SEARCH_DELAY_MS = 150
/** Hits of one kind. */
const ITEM_HITS = 8
const OTHER_HITS = 6
/** The shortest limit among the searches the query goes to (sites and the Spürnase page). */
const QUERY_MAX = 100

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const modifierKey = () => (IS_MAC ? '⌘' : m.palette_shortcut_ctrl())

/** Top-bar button opening the palette; an icon alone on phones. */
export function CommandPaletteButton(props: { onOpen: () => void }) {
	return (
		<button
			type="button"
			class="palette-trigger focus-ring"
			aria-haspopup="dialog"
			aria-keyshortcuts={IS_MAC ? 'Meta+K' : 'Control+K'}
			aria-label={m.palette_trigger()}
			title={m.palette_title()}
			onClick={() => props.onOpen()}
		>
			<Icon name="search" />
			<span class="palette-trigger-label">{m.palette_trigger()}</span>
			<kbd class="palette-trigger-key">{modifierKey()} K</kbd>
		</button>
	)
}

type PaletteProps = { user: SessionUser; area: Area }

/** The palette's dialog. Ctrl+K / ⌘K toggles it from anywhere in the app. */
export function CommandPalette(
	props: PaletteProps & { open: boolean; setOpen: (open: boolean) => void },
) {
	onMount(() => {
		const onShortcut = (e: KeyboardEvent) => {
			const modified = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey
			if (!modified || e.key.toLowerCase() !== 'k') return
			// Also keeps the browser from focusing its own search bar.
			e.preventDefault()
			props.setOpen(!props.open)
		}
		window.addEventListener('keydown', onShortcut)
		onCleanup(() => window.removeEventListener('keydown', onShortcut))
	})
	return (
		<Modal
			class="command-palette"
			ariaLabel={m.palette_title()}
			hideCloseButton
			open={props.open}
			onClose={() => props.setOpen(false)}
		>
			{/* Mounted only while open: nothing loads before, and each time starts empty. */}
			<Palette user={props.user} area={props.area} close={() => props.setOpen(false)} />
		</Modal>
	)
}

/**
 * The rows of an answer that hold for `query`: all if it is the one `answered`,
 * else those whose name has every word, so that hits don't flicker while typing.
 */
function stillMatching<T extends { name: string }>(
	rows: readonly T[],
	answered: string | undefined,
	query: string,
): readonly T[] {
	return answered === query ? rows : rows.filter((row) => hasWords(row.name, query))
}

function hasWords(text: string, query: string) {
	const folded = normalizeSearchText(text)
	return normalizeSearchText(query)
		.split(' ')
		.every((word) => folded.includes(word))
}

/** All locations of the tree, each with the names above it. */
function locationRows(
	nodes: readonly LocationNode[],
	path: string[] = [],
): (LocationNode & { path: string[] })[] {
	return nodes.flatMap((node) => [
		{ ...node, path },
		...locationRows(node.children, [...path, node.name]),
	])
}

function Palette(props: PaletteProps & { close: () => void }) {
	const router = useRouter()
	const navigate = useNavigate()
	const listId = createUniqueId()
	// Doesn't change while the palette is open. Items need no right: some may be shared with the user.
	const maps = can(props.user, 'map.read')
	const [query, setQuery] = createSignal('')
	/** Key of the item the user moved to; none keeps the first one active. */
	const [picked, setPicked] = createSignal<string>()
	let input!: HTMLInputElement
	let list!: HTMLDivElement

	const current = createMemo(() => query().trim())
	const adding = () => isAddQuery(current())
	/** The query the server is asked for: `current`, once typing pauses. */
	const [settled, setSettled] = createSignal('')
	let timer: ReturnType<typeof setTimeout> | undefined
	createEffect(
		on(current, (q) => {
			clearTimeout(timer)
			if (!q || isAddQuery(q)) setSettled('')
			else timer = setTimeout(() => setSettled(q), SEARCH_DELAY_MS)
		}),
	)
	onCleanup(() => clearTimeout(timer))

	const typesQ = useQuery(() => itemTypesQuery(false))
	const locationsQ = useQuery(() => locationsQuery())
	const tagsQ = useQuery(() => tagsQuery())
	const itemsQ = useQuery(() => {
		const q = settled()
		return {
			queryKey: ['items', 'palette', q],
			queryFn: async () => ({
				q,
				rows: (await rpc.search.items({ q, limit: ITEM_HITS, sort: 'relevance' })).items,
			}),
			enabled: !!q,
			placeholderData: <T,>(previous: T) => previous,
		}
	})
	const sourcesQ = useQuery(() => ({ ...bibliographyQuery(), enabled: maps }))
	const entryList = maps ? createEntryList(() => ({ q: settled() || undefined })) : undefined

	const types = steadyData(typesQ)
	const locations = steadyData(locationsQ)
	const tags = steadyData(tagsQ)
	const items = steadyData(itemsQ)
	const sources = steadyData(sourcesQ)
	const facets = createMemo(() =>
		filterFacets({ types: types(), locations: locations(), tags: tags() }),
	)

	/** Typed coordinates: that spot on the map. */
	function positionGroup(): PaletteGroup {
		const at = maps ? searchedCoordinates(current()) : undefined
		return {
			key: 'position',
			label: m.nav_map(),
			items: at
				? [
						{
							key: 'position',
							label: m.palette_position({ position: formatCoordinates(at) }),
							href: router.buildLocation({ to: '/map', search: at }).href,
							icon: 'map-pin',
						},
					]
				: [],
		}
	}

	function filterGroup(): PaletteGroup {
		const suggestions = suggestFilters(current(), facets())
		return {
			key: 'filtered',
			label: m.palette_filtered(),
			items: suggestions.map((suggestion) => {
				const filters = suggestion.facets.map((f) => f.label).join(' · ')
				const target = router.buildLocation({
					to: '/items',
					search: facetSearch(suggestion),
				}).href
				return {
					key: `filter:${target}`,
					label: suggestion.search
						? m.palette_filtered_items_search({ filters, search: suggestion.search })
						: m.palette_filtered_items({ filters }),
					href: target,
					icon: 'filter',
					facets: suggestion.facets,
				}
			}),
		}
	}

	function itemGroup(): PaletteGroup {
		const answer = items()
		return {
			key: 'items',
			label: m.nav_items(),
			items: stillMatching(answer?.rows ?? [], answer?.q, current()).map((item) => ({
				key: `item:${item.id}`,
				label: item.name,
				detail: [item.typeName, item.locationName].filter(Boolean).join(' · '),
				href: router.buildLocation({ to: '/items/$itemId', params: { itemId: item.id } })
					.href,
				icon: 'package',
			})),
		}
	}

	function locationGroup(): PaletteGroup {
		return {
			key: 'locations',
			label: m.nav_locations(),
			items: locationRows(locations() ?? [])
				.filter((location) => hasWords(location.name, current()))
				.slice(0, OTHER_HITS)
				.map((location) => ({
					key: `location:${location.id}`,
					label: location.name,
					detail: location.path.join(' › '),
					href: router.buildLocation({
						to: '/locations/$locationId',
						params: { locationId: location.id },
					}).href,
					icon: LOCATION_KIND_ICONS[location.kind],
				})),
		}
	}

	function siteGroup(): PaletteGroup {
		const entries = stillMatching(entryList?.shown() ?? [], settled(), current())
		return {
			key: 'sites',
			label: m.nav_sites(),
			items: entries.slice(0, OTHER_HITS).map((entry) =>
				isPin(entry)
					? {
							key: `pin:${entry.id}`,
							label: entry.name,
							detail: entry.location?.name,
							href: router.buildLocation({ to: '/map', search: { site: entry.id } })
								.href,
							icon: entry.icon,
						}
					: {
							key: `site:${entry.id}`,
							label: entry.name,
							href: router.buildLocation({
								to: '/sites/$siteId',
								params: { siteId: entry.id },
							}).href,
							icon: SITE_CATEGORY_ICONS[entry.category],
						},
			),
		}
	}

	function sourceGroup(): PaletteGroup {
		const found = filterEntries(sources() ?? [], { q: current() })
		return {
			key: 'sources',
			label: m.nav_bibliography(),
			items: sortEntries(found, DEFAULT_ENTRY_SORT)
				.slice(0, OTHER_HITS)
				.map((entry) => ({
					key: `source:${entry.id}`,
					label: entry.title,
					detail: [entry.author, entry.year].filter(Boolean).join(' · '),
					href: router.buildLocation({
						to: '/bibliography/$entryId',
						params: { entryId: entry.id },
					}).href,
					icon: 'book',
				})),
		}
	}

	/** The results pages, always there: Enter works before any hit has arrived. */
	function showAllGroup(): PaletteGroup {
		const q = current()
		const pages: PaletteItem[] = [
			{
				key: 'all:items',
				label: m.palette_search_items({ q }),
				href: router.buildLocation({ to: '/items', search: { q } }).href,
				icon: 'search',
			},
		]
		if (maps) {
			pages.push({
				key: 'all:spurnase',
				label: m.palette_search_spurnase({ q }),
				href: router.buildLocation({ to: '/spurnase/search', search: { q } }).href,
				icon: 'search',
			})
		}
		if (props.area === 'spurnase') pages.reverse()
		return { key: 'all', label: m.palette_show_all(), items: pages }
	}

	const groups = createMemo((): PaletteGroup[] => {
		if (!current()) return [exampleGroup(props.user, props.area, facets())]
		const things: PaletteGroup[] = []
		if (!adding()) {
			const household = [itemGroup(), locationGroup()]
			const history = maps ? [siteGroup(), sourceGroup()] : []
			things.push(
				...(props.area === 'spurnase'
					? [...history, ...household]
					: [...household, ...history]),
				showAllGroup(),
			)
		}
		return [
			positionGroup(),
			filterGroup(),
			...commandGroups(current(), props.user, props.area),
			...things,
		]
	})
	const shown = createMemo(() => groups().filter((group) => group.items.length > 0))
	const options = createMemo(() => shown().flatMap((group) => group.items))
	const activeIndex = createMemo(() =>
		Math.max(
			0,
			options().findIndex((item) => item.key === picked()),
		),
	)

	const failed = () =>
		!!current() &&
		!adding() &&
		((settled() === current() && itemsQ.isError) ||
			locationsQ.isError ||
			(maps && (!!entryList?.error() || !!entryList?.searchFailed() || sourcesQ.isError)))
	const pending = () => {
		const q = current()
		if (!q || adding()) return false
		const household = (items()?.q !== q && !itemsQ.isError) || locationsQ.isPending
		const history =
			maps && (!!entryList?.loading() || !!entryList?.searching() || sourcesQ.isPending)
		return settled() !== q || household || history
	}
	const nothingFound = () => !!current() && shown().every((group) => group.key === 'all')

	/** Rest of the word being typed; empty without a completion. */
	const completion = createMemo(() =>
		completeQuery(query(), facets(), options()[activeIndex()]?.facets ?? []),
	)

	createEffect(() => {
		const index = activeIndex()
		options()
		// The first one with its group's heading.
		if (index === 0) list.scrollTop = 0
		else list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
	})

	function enter(value: string) {
		setPicked(undefined)
		setQuery(value)
		input.focus()
	}

	function choose(item: PaletteItem, newTab: boolean) {
		if (item.query !== undefined) return enter(item.query)
		const target = item.href
		if (target === undefined) return
		if (newTab) window.open(target, '_blank', 'noopener')
		// Closed first, so that a page's question about unsaved changes can be answered.
		props.close()
		if (!newTab) void navigate({ href: target })
	}

	function onClick(e: MouseEvent, item: PaletteItem) {
		if (item.query === undefined && (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) {
			// The browser follows the link, which has to stay in the page until then.
			setTimeout(props.close)
			return
		}
		e.preventDefault()
		choose(item, false)
	}

	/** Tab, or → with the cursor at the end, accepts the completion. */
	function acceptsCompletion(e: KeyboardEvent) {
		if (!completion() || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return false
		const atEnd =
			input.selectionStart === query().length && input.selectionEnd === query().length
		return e.key === 'Tab' || (e.key === 'ArrowRight' && atEnd)
	}

	function move(step: number) {
		const count = options().length
		if (count) setPicked(options()[(activeIndex() + step + count) % count]?.key)
	}

	function onKeyDown(e: KeyboardEvent) {
		if (e.isComposing) return
		if (acceptsCompletion(e)) {
			e.preventDefault()
			enter(query() + completion())
		} else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault()
			move(e.key === 'ArrowDown' ? 1 : -1)
		} else if (e.key === 'Enter') {
			e.preventDefault()
			const item = options()[activeIndex()]
			if (item) choose(item, e.ctrlKey || e.metaKey || e.shiftKey)
		}
	}

	return (
		<>
			<div class="command-palette-input-row">
				<Icon name="search" />
				<div class="command-palette-field">
					<input
						ref={input}
						type="text"
						class="command-palette-input"
						autofocus
						placeholder={m.palette_placeholder()}
						aria-label={m.palette_placeholder()}
						role="combobox"
						aria-expanded="true"
						aria-controls={listId}
						aria-autocomplete="list"
						aria-activedescendant={
							options().length ? `${listId}-${activeIndex()}` : undefined
						}
						autocomplete="off"
						autocapitalize="off"
						enterkeyhint="go"
						spellcheck={false}
						maxlength={QUERY_MAX}
						value={query()}
						onInput={(e) => enter(e.currentTarget.value)}
						onKeyDown={onKeyDown}
					/>
					<Show when={completion()}>
						<div class="command-palette-completion" aria-hidden="true">
							<span class="command-palette-typed">{query()}</span>
							{completion()}
						</div>
					</Show>
				</div>
			</div>
			<div
				ref={list}
				class="command-palette-options"
				role="listbox"
				id={listId}
				aria-label={m.palette_title()}
			>
				<For each={shown()}>
					{(group) => (
						<div>
							<div class="command-palette-group" aria-hidden="true">
								{group.label}
							</div>
							<For each={group.items}>
								{(item) => {
									const index = () => options().indexOf(item)
									const active = () => index() === activeIndex()
									return (
										<a
											href={item.href}
											id={`${listId}-${index()}`}
											role="option"
											tabIndex={-1}
											aria-selected={active()}
											class="command-palette-option"
											classList={{
												'command-palette-option-active': active(),
											}}
											onPointerMove={() => setPicked(item.key)}
											// Keeps the focus in the input.
											onMouseDown={(e) => e.preventDefault()}
											onClick={(e) => onClick(e, item)}
										>
											<Icon name={item.icon} size={16} class="muted" />
											<span class="command-palette-label">{item.label}</span>
											<Show when={item.detail}>
												<span class="command-palette-detail">
													{item.detail}
												</span>
											</Show>
										</a>
									)
								}}
							</For>
						</div>
					)}
				</For>
			</div>
			<Show when={failed()}>
				<p class="command-palette-status command-palette-error" role="alert">
					{m.palette_incomplete()}
				</p>
			</Show>
			<Show when={nothingFound() && (pending() || !failed())}>
				<p class="command-palette-status" role="status">
					{pending() ? m.palette_searching() : m.palette_no_match({ q: current() })}
				</p>
			</Show>
			<div class="command-palette-hints" aria-hidden="true">
				<span>
					<kbd>↑</kbd>
					<kbd>↓</kbd> {m.palette_hint_navigate()}
				</span>
				<Show when={completion()}>
					<span>
						<kbd>{m.palette_key_tab()}</kbd> {m.palette_hint_complete()}
					</span>
				</Show>
				<span>
					<kbd>↵</kbd> {m.palette_hint_open()}
				</span>
				<span>
					<kbd>{modifierKey()}</kbd>
					<kbd>↵</kbd> {m.palette_hint_new_tab()}
				</span>
			</div>
		</>
	)
}
