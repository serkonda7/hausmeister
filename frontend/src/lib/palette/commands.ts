// The palette's pages, actions and example searches, limited to what the user may open.
import { normalizeSearchText } from 'shared/src/normalize'
import { m } from 'shared/src/paraglide/messages'
import { type Area, hasSpurnase } from '~/lib/area'
import { AREAS, canAdd, navFor, type NavUser } from '~/lib/nav'
import type { FilterFacet, PaletteGroup, PaletteItem } from './types'

/** A query starting with "+" asks for something to add, not for things that exist. */
export const isAddQuery = (query: string) => query.trim().startsWith('+')

/** Folded like the app's other searches; "+" is a word of its own ("+gegenstand"). */
const searchWords = (text: string) =>
	normalizeSearchText(text.replaceAll('+', ' + ')).split(' ').filter(Boolean)

/** Whether every query word occurs in what the item shows or in its keywords, in any order. */
function matches(item: PaletteItem, words: readonly string[]): boolean {
	const text = searchWords(`${item.label} ${item.keywords ?? ''} ${item.detail ?? ''}`).join(' ')
	return words.every((w) => text.includes(w))
}

/** Every page and add form the user may open, those of `area` first. */
function commands(user: NavUser, area: Area) {
	// Both maps: the first entry of a target wins.
	const pages = new Map<string, PaletteItem>()
	const actions = new Map<string, PaletteItem>()
	const page = (item: Omit<PaletteItem, 'key'> & { href: string }) => {
		if (!pages.has(item.href)) pages.set(item.href, { key: `page:${item.href}`, ...item })
	}
	const other: Area = area === 'hausmeister' ? 'spurnase' : 'hausmeister'
	const both = hasSpurnase(user)
	for (const a of both ? [area, other] : [area]) {
		for (const group of navFor(user, a)) {
			const admin = group.id === 'admin'
			const areaName = both && !admin ? AREAS[a].label() : undefined
			for (const e of group.entries) {
				const detail = admin ? group.label?.() : areaName
				page({ href: e.to, label: e.label(), icon: e.icon, detail })
				if (!e.add || !canAdd(e, user) || actions.has(e.add.to)) continue
				actions.set(e.add.to, {
					key: `add:${e.add.to}`,
					label: e.add.label(),
					href: e.add.to,
					icon: 'plus',
					detail: areaName,
					keywords: `+ ${e.label()}`,
				})
			}
		}
	}
	page({ href: '/account', label: m.account_nav(), icon: 'user-circle' })
	page({ href: '/notifications', label: m.notifications_title(), icon: 'bell' })
	return { pages: [...pages.values()], actions: [...actions.values()] }
}

export function commandGroups(query: string, user: NavUser, area: Area): PaletteGroup[] {
	const words = searchWords(query)
	const { pages, actions } = commands(user, area)
	return [
		{ key: 'pages', label: m.palette_pages(), items: pages.filter((i) => matches(i, words)) },
		{
			key: 'actions',
			label: m.palette_actions(),
			items: actions.filter((i) => matches(i, words)),
		},
	]
}

/** Example searches shown without a query. */
export function exampleGroup(
	user: NavUser,
	area: Area,
	facets: readonly FilterFacet[],
): PaletteGroup {
	const { pages, actions } = commands(user, area)
	const status =
		area === 'hausmeister'
			? facets.find((f) => f.dimension === 'status' && f.value === 'on_loan')
			: undefined
	const named =
		facets.find((f) => f.dimension === 'type') ?? facets.find((f) => f.dimension === 'loc')
	const examples = [
		// Not the start page: its name says little as a search.
		[pages.find((p) => p.href !== AREAS[area].home)?.label, m.palette_example_page()],
		[status && `${m.palette_key_status()}:${status.label}`, m.palette_example_filter()],
		[named?.label, m.palette_example_filter()],
		[actions[0]?.keywords, m.palette_example_add()],
	]
	return {
		key: 'examples',
		label: m.palette_examples(),
		items: examples.flatMap(([query, detail]) =>
			query
				? [
						{
							key: `example:${detail}:${query}`,
							label: query,
							query,
							detail,
							icon: 'search',
						},
					]
				: [],
		),
	}
}
