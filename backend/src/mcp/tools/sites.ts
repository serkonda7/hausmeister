// Historic sites: list, detail, article, parts, sources and linked items.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { idSchema } from 'shared/src/items/inputs'
import {
	SITE_ALIASES_MAX,
	SITE_CATEGORIES,
	SITE_EVENT_DATE_MAX,
	SITE_EVENT_TEXT_MAX,
	SITE_FACT_LABEL_MAX,
	SITE_FACT_VALUE_MAX,
	SITE_HAZARD_NOTE_MAX,
	SITE_NAME_MAX,
	SITE_PART_NAME_MAX,
	SITE_PART_NOTE_MAX,
	SITE_SUMMARY_MAX,
} from 'shared/src/sites/constants'
import {
	addPartInput,
	addSourceInput,
	createSiteInput,
	searchSitesInput,
	siteIdInput,
	siteItemInput,
	updatePartInput,
	updateSiteInput,
	updateSourceInput,
} from 'shared/src/sites/inputs'
import { shapeAnchor, type SiteShape } from 'shared/src/sites/shape'
import { getDb } from '../../db/client'
import { addPart, updatePart } from '../../sites/parts'
import {
	createSite,
	getSite,
	linkItem,
	listRevisions,
	listSites,
	searchSites,
	sitesForItem,
	updateSite,
} from '../../sites/service'
import { addSource, updateSource } from '../../sites/sources'
import { type Tool, tool } from '../tool'

const LIST_DEFAULT = 30
const PHOTOS_MAX = 40
const ITEMS_MAX = 50
const REVISIONS_MAX = 20

const listInput = type({
	'category?': type.enumerated(...SITE_CATEGORIES),
	'limit?': '1 <= number.integer <= 100',
	'offset?': 'number.integer >= 0',
}).merge(searchSitesInput.partial())

const revisionsInput = siteIdInput.merge({ 'version?': 'number.integer >= 1' })

// The shared schema drops undeclared keys, so a `visibility` sent anyway never reaches the service.
const patchInput = updateSiteInput.omit('visibility')

const position = {
	lat: 'Latitude, WGS 84 decimal degrees.',
	lng: 'Longitude, WGS 84 decimal degrees.',
}

const markup =
	'Markdown subset: paragraphs, ## and ### headings, bullet and numbered lists, > quotes, **bold**, *italic*, [text](https://…). [^3] cites the source with number 3 (see get_site sources, add_site_source).'

const siteHints = {
	...position,
	name: `At most ${SITE_NAME_MAX} characters.`,
	aliases: `Other names, separated by commas; at most ${SITE_ALIASES_MAX} characters.`,
	accessNote: 'How or whether one may get there; at most 300 characters.',
	heritage: 'Listed monument: building (Baudenkmal) or ground (Bodendenkmal).',
	access: 'free; grounds (grounds accessible, building locked); permission; guided (only with a tour); closed. null = unknown.',
	usage: 'in_use, partly_used or vacant. null = unknown.',
	hazards:
		'Dangers on site: collapse, fire_damage, fall (drops, shafts), pollutants, munitions. Empty = unknown, not safe. The whole list, it replaces the old one.',
	hazardNote: `What exactly is dangerous, e.g. "Dach im Westflügel eingestürzt"; at most ${SITE_HAZARD_NOTE_MAX} characters.`,
	security:
		'Surveillance: cameras, guards, alarm, or only none (checked, nothing found). Empty = unknown, not unwatched. The whole list, it replaces the old one. Not shown on public links.',
	checkedOn:
		'YYYY-MM-DD: when access, usage, hazards and security were last checked. null = unknown. Set it only if they were actually checked then.',
	built: 'Free text, e.g. "um 1890"; at most 60 characters.',
	usedUntil: 'Free text, e.g. "1986" or "Ende der 1960er"; at most 60 characters.',
	summary: `Plain text, at most ${SITE_SUMMARY_MAX} characters.`,
	facts: `Building data as label/value rows, e.g. label "Nutzfläche", value "750 m²"; label at most ${SITE_FACT_LABEL_MAX}, value at most ${SITE_FACT_VALUE_MAX} characters. The whole list in display order.`,
	timeline: `Usage history; date is free text ("um 1850", at most ${SITE_EVENT_DATE_MAX} characters), text takes inline Markdown with [^n] citations (at most ${SITE_EVENT_TEXT_MAX}). The whole list in display order.`,
	article: markup,
	unconfirmed: 'true while nobody has checked the entry. Default false.',
}

const siteIdHint = 'The place, from list_sites.'

const partHints = {
	...position,
	name: `At most ${SITE_PART_NAME_MAX} characters.`,
	note: `Plain text, at most ${SITE_PART_NOTE_MAX} characters.`,
	shape: 'A drawn line (2+ points) or area (3+ points, not closed); lat/lng are then computed from it.',
	access: 'free, permission, guided or closed, if it differs from the place. null = as the place.',
	hazards:
		'Dangers at this part: collapse, fire_damage, fall (drops, shafts), pollutants, munitions. Empty = unknown, not safe. The whole list, it replaces the old one.',
}

const sourceHints = {
	entryId:
		'An existing bibliography entry (list_bibliography). Give exactly one of entryId and entry.',
	entry: 'A new bibliography entry, only if the work is not listed yet.',
	pages: 'Where in the work, e.g. "S. 12–14"; at most 100 characters.',
}

/** A drawn part has its number at the shape's anchor, as in the editor. */
const anchored = <T extends { shape?: SiteShape | null }>(part: T): T =>
	part.shape ? { ...part, ...shapeAnchor(part.shape) } : part

export const siteTools: Tool[] = [
	tool({
		name: 'list_sites',
		title: 'Karteneinträge suchen',
		description:
			'Historic places on the local history map (Spürnase), sorted by name: id, name, category, position, state (condition, access, usage; hazards includes those of the parts; empty = unknown) and summary. Filter with q and category; `matched` counts all hits, page with offset. Use get_site for everything about one.',
		input: listInput,
		hints: {
			q: 'Words that must all occur somewhere in the entry (name, article, facts, sources, parts, photo captions); case and accents are ignored. At most 100 characters.',
			limit: `Default ${LIST_DEFAULT}.`,
		},
		needs: 'map.read',
		handler: ({ ctx, data: { q, category, limit = LIST_DEFAULT, offset = 0 } }) => {
			const all = listSites(getDb(), ctx)
			const found = q === undefined ? undefined : new Set(searchSites(getDb(), ctx, { q }))
			const matching = all.filter(
				(s) => (!found || found.has(s.id)) && (!category || s.category === category),
			)
			const page = matching.slice(offset, offset + limit)
			return {
				total: all.length,
				matched: matching.length,
				omitted: matching.length - page.length,
				sites: page.map(({ coverPhotoId: _, updatedAt: __, ...site }) => site),
			}
		},
	}),
	tool({
		name: 'get_site',
		title: 'Karteneintrag ansehen',
		description:
			'One historic place in full: data, facts, timeline, article, parts, numbered sources, linked items, photo captions, plus its `version` (needed by update_site) and `level` (view, edit or manage: what you may do). Ids come from list_sites. Drawn shapes of parts are reduced to their kind and point count.',
		input: siteIdInput,
		needs: 'map.read',
		handler: ({ ctx, data }) => {
			const { photos, parts, items, ...site } = getSite(getDb(), ctx, data)
			return {
				...site,
				parts: parts.map(({ shape, ...part }) => ({
					...part,
					shape: shape && { kind: shape.kind, pointCount: shape.points.length },
				})),
				itemCount: items.length,
				items: items.slice(0, ITEMS_MAX).map(({ typeIcon: _, ...item }) => item),
				photoCount: photos.length,
				photos: photos
					.slice(0, PHOTOS_MAX)
					.map(({ id, caption, dated, group }) => ({ id, caption, dated, group })),
			}
		},
	}),
	tool({
		name: 'get_site_history',
		title: 'Versionen eines Karteneintrags',
		description: `Earlier states of a place's article, newest first (at most ${REVISIONS_MAX}): version, author, date and length. Pass \`version\` to also get that article text. Needs edit rights on the place.`,
		input: revisionsInput,
		hints: { version: 'A version from this list, to read its article.' },
		needs: 'map.write',
		handler: ({ ctx, data: { siteId, version } }) => {
			const all = listRevisions(getDb(), ctx, { siteId })
			const shown = all.find((r) => r.version === version)
			return {
				total: all.length,
				omitted: Math.max(0, all.length - REVISIONS_MAX),
				revisions: all
					.slice(0, REVISIONS_MAX)
					.map(({ article, ...r }) => ({ ...r, length: article.length })),
				...(version !== undefined && { article: shown?.article ?? null }),
			}
		},
	}),
	tool({
		name: 'get_item_sites',
		title: 'Karteneinträge zu einem Gegenstand',
		description:
			'The historic places linked to an inventory item (id, name, category). The item id comes from the inventory tools.',
		input: type({ itemId: idSchema }),
		needs: 'map.read',
		handler: ({ ctx, data }) => {
			const all = sitesForItem(getDb(), ctx, data.itemId)
			return { total: all.length, sites: all.slice(0, 100) }
		},
	}),
	tool({
		name: 'create_site',
		title: 'Karteneintrag anlegen',
		description:
			'Adds a historic place to the map and returns its id (it starts at version 1). Check list_sites first to avoid duplicates. To cite sources, create without [^n] citations, then add_site_source, then write the citations with the returned numbers using update_site: a number already used in the text is skipped when sources are numbered.',
		input: createSiteInput,
		hints: {
			...siteHints,
			visibility:
				'household (default): the family sees it; private: only you and admins. Cannot be changed here later.',
		},
		needs: 'map.write',
		write: true,
		handler: ({ ctx, data }) => createSite(getDb(), ctx, data),
	}),
	tool({
		name: 'update_site',
		title: 'Karteneintrag ändern',
		description:
			'Changes a place: only the given fields change, null clears an optional one (`[]` for `hazards` and `security`), but `facts`, `timeline`, `hazards`, `security` and `article` each replace the whole content, so read them with get_site first and send them complete. `version` must be the one last read, otherwise it fails with a conflict; returns the new version. Visibility cannot be changed.',
		input: patchInput,
		hints: { ...siteHints, id: siteIdHint, version: 'From get_site or the last update_site.' },
		needs: 'map.write',
		write: true,
		handler: ({ ctx, data }) => updateSite(getDb(), ctx, data),
	}),
	tool({
		name: 'add_site_source',
		title: 'Quellenangabe hinzufügen',
		description:
			'Adds a numbered source to a place and returns its id and `number`, to be cited as [^number] in the article or timeline. Prefer an existing bibliography entry (entryId from list_bibliography) over creating a new one. Calling it twice adds two sources.',
		input: addSourceInput,
		hints: { ...sourceHints, siteId: siteIdHint },
		needs: 'map.write',
		write: true,
		handler: ({ ctx, data }) => addSource(getDb(), ctx, data),
	}),
	tool({
		name: 'update_site_source',
		title: 'Quellenangabe ändern',
		description:
			'Replaces what a source cites; its number stays. Give exactly one of entryId and entry, and send `pages` again: omitted, it is cleared. Source ids and current values come from get_site. To correct the work itself use update_bibliography_entry.',
		input: updateSourceInput,
		hints: { ...sourceHints, id: 'The id of the source, not of the entry.' },
		needs: 'map.write',
		write: true,
		handler: ({ ctx, data }) => updateSource(getDb(), ctx, data),
	}),
	tool({
		name: 'add_site_part',
		title: 'Teilobjekt hinzufügen',
		description:
			'Adds a part with its own position to a place, e.g. an entrance or a shaft, and returns its id.',
		input: addPartInput,
		hints: { ...partHints, siteId: siteIdHint },
		needs: 'map.write',
		write: true,
		handler: ({ ctx, data }) => addPart(getDb(), ctx, anchored(data)),
	}),
	tool({
		name: 'update_site_part',
		title: 'Teilobjekt ändern',
		description:
			'Changes a part of a place (id from get_site). name, lat and lng are always written, so send the current values for what stays. Omitted `note`, `shape`, `access` and `hazards` are kept; null removes note, shape or access, [] removes the hazards; when a part has a shape, keep its lat/lng; a new shape computes them.',
		input: updatePartInput,
		hints: { ...partHints, id: 'The id of the part, not of the site.' },
		needs: 'map.write',
		write: true,
		idempotent: true,
		handler: ({ ctx, data }) => updatePart(getDb(), ctx, anchored(data)),
	}),
	tool({
		name: 'link_site_item',
		title: 'Gegenstand mit Karteneintrag verknüpfen',
		description:
			'Links an inventory item (id from the inventory tools) to a place. Linking an existing link changes nothing.',
		input: siteItemInput,
		hints: { siteId: siteIdHint },
		needs: 'map.write',
		write: true,
		idempotent: true,
		handler: ({ ctx, data }) => linkItem(getDb(), ctx, data),
	}),
]
