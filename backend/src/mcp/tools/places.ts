// Places, item types and tags.
import { type } from 'arktype'
import { activeFields } from 'shared/src/item-types/fields'
import type { TreeNode } from 'shared/src/item-types/tree'
import { typeIdInput } from 'shared/src/item-types/type-input'
import {
	createLocationInput,
	idSchema,
	moveLocationInput,
	updateLocationInput,
} from 'shared/src/items/inputs'
import { getItemType, listItemTypes } from '../../item-types/service'
import {
	createLocation,
	getLocation,
	listLocations,
	moveLocation,
	updateLocation,
} from '../../locations/service'
import { itemsDb } from '../../search/ready'
import { listTags } from '../../tags/service'
import { type Tool, tool } from '../tool'

/** Maps every node of a tree; empty `children` and the derivable `depth` are left out. */
function mapTree<T extends object, R extends object>(
	nodes: TreeNode<T>[],
	map: (node: Omit<TreeNode<T>, 'children' | 'depth'>) => R,
): object[] {
	return nodes.map(({ children, depth: _, ...node }) => ({
		...map(node),
		...(children.length && { children: mapTree(children, map) }),
	}))
}

const notesHint = 'Max 2000 characters; null or "" = none.'
const nameHint = 'Max 80 characters; unique among its siblings.'

export const placeTools: Tool[] = [
	tool({
		name: 'list_locations',
		title: 'Orte auflisten',
		description:
			'The tree of places (building, room, furniture, box …) with ids, short codes and item counts (itemCount direct, totalCount with sub-places). Use it to find locationId values.',
		input: type({}),
		handler: ({ ctx }) =>
			mapTree(listLocations(itemsDb(), ctx), ({ coverPhotoId: _, notes, ...node }) => ({
				...node,
				...(notes && { notes }),
			})),
	}),
	tool({
		name: 'get_location',
		title: 'Ort ansehen',
		description:
			'One place with its path, sub-places and whether the caller may edit it. For the items in it, call search_items with locationId.',
		input: type({ id: idSchema }),
		hints: { id: 'From list_locations or lookup_code.' },
		handler: ({ ctx, data }) => getLocation(itemsDb(), ctx, data.id),
	}),
	tool({
		name: 'list_item_types',
		title: 'Typen auflisten',
		description:
			'The tree of item types with ids and tracking ("individual" things or counted "stock"). Use it to find the typeId for create_item or search_items; get_item_type gives the fields of one.',
		input: type({ 'includeArchived?': 'boolean' }),
		hints: { includeArchived: 'Default false.' },
		handler: ({ ctx, data }) =>
			mapTree(
				listItemTypes(itemsDb(), ctx, { includeArchived: data.includeArchived ?? false }),
				({ id, name, tracking, archivedAt, canEdit }) => ({
					id,
					name,
					tracking,
					canEdit,
					...(archivedAt && { archived: true }),
				}),
			),
	}),
	tool({
		name: 'get_item_type',
		title: 'Typ ansehen',
		description:
			'One item type with the fields its items have, inherited ones included: key, label, kind, options and whether required. These define the `attributes` of create_item and update_item. Stored values: text/longtext/url/isbn string; integer/decimal number; measure {value, unit}; rating [{userId, score 0-5}]; boolean; date "YYYY-MM-DD"; select one option; multiselect array of options; user/item id; fields with multiple=true take an array.',
		input: typeIdInput,
		hints: { id: 'From list_item_types.' },
		handler: ({ ctx, data }) => {
			const t = getItemType(itemsDb(), ctx, data.id)
			const { id, name, parentId, tracking, ancestors, childIds, canEdit } = t
			return {
				id,
				name,
				parentId,
				tracking,
				archived: !!t.archivedAt,
				ancestors,
				childIds,
				canEdit,
				fields: activeFields(t.effectiveFields),
			}
		},
	}),
	tool({
		name: 'list_tags',
		title: 'Schlagwörter auflisten',
		description: 'All tags with ids, names and how many visible items carry each.',
		input: type({}),
		handler: ({ ctx }) => listTags(itemsDb(), ctx),
	}),
	tool({
		name: 'create_location',
		title: 'Ort anlegen',
		description: 'Creates a place and returns its id and shortCode.',
		input: createLocationInput,
		hints: {
			name: nameHint,
			parentId: 'From list_locations; omit or null for top level.',
			kind: 'Default "other".',
			notes: notesHint,
		},
		write: true,
		handler: ({ ctx, data }) => createLocation(itemsDb(), ctx, data),
	}),
	tool({
		name: 'update_location',
		title: 'Ort ändern',
		description: 'Renames a place or changes its kind or notes; omitted properties stay.',
		input: updateLocationInput,
		hints: { id: 'From list_locations.', name: nameHint, notes: notesHint },
		write: true,
		idempotent: true,
		handler: ({ ctx, data }) => updateLocation(itemsDb(), ctx, data),
	}),
	tool({
		name: 'move_location',
		title: 'Ort verschieben',
		description: 'Moves a place, with everything in it, under another place.',
		input: moveLocationInput,
		hints: {
			id: 'From list_locations.',
			parentId: 'New parent from list_locations; null = top level.',
		},
		write: true,
		idempotent: true,
		handler: ({ ctx, data }) => moveLocation(itemsDb(), ctx, data),
	}),
]
