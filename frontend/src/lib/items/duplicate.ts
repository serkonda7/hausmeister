// What "Duplizieren" copies from an item into the add page. The source comes
// from the normal item query, so invisible items, prices below `edit` and
// hidden references never arrive here.
import { formatNumber } from 'shared/src/format'
import { activeFields, type FieldDefinition } from 'shared/src/item-types/fields'
import type { ItemDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import type { Placement } from '~/components/items/location-picker'
import type { OwnerValue } from '~/components/items/owner-picker'
import { baseValuesFromItem, emptyBaseValues, type ItemBaseValues } from './form'

/** Values that identify one physical piece, by key or label. */
const SERIAL = /serial|serien[\s_-]?(nummer|nr)/i

const isSerial = (f: FieldDefinition) => SERIAL.test(f.key) || SERIAL.test(f.label)

export function duplicateValues(
	source: ItemDetail,
	opts: {
		userId: string
		/** The user may give the copy to this owner. */
		canAssign: (userId: string) => boolean
		canSeeLocation: (locationId: string) => boolean
	},
) {
	const it = source.item
	const stock = source.type.tracking === 'stock'
	const {
		status: _status,
		place: _place,
		...base
	}: ReturnType<typeof baseValuesFromItem> = baseValuesFromItem(source)
	const empty = emptyBaseValues()
	// A copy is not split. As when a split ends: the total, and the minimums added up.
	const mins = (source.portions ?? []).flatMap((p) => p.minQuantity ?? [])
	const values: ItemBaseValues = {
		...base,
		tags: [...base.tags],
		...(mins.length
			? {
					minQuantity: formatNumber(
						mins.reduce((a, b) => a + b, 0),
						6,
					),
				}
			: {}),
		...(stock
			? {}
			: { quantity: empty.quantity, unit: empty.unit, minQuantity: empty.minQuantity }),
	}

	const attributes: Record<string, unknown> = {}
	for (const f of activeFields(source.type.effectiveFields)) {
		const v = it.attributes[f.key]
		if (f.kind !== 'rating' && v !== undefined && !isSerial(f))
			attributes[f.key] = structuredClone(v)
	}

	const notes: string[] = []
	if (source.type.archived) notes.push(m.item_copy_type_archived({ type: source.type.name }))
	if (it.level !== 'edit' && it.level !== 'manage') notes.push(m.item_copy_no_price())
	if (Object.keys(source.hiddenReferences).length) notes.push(m.item_copy_hidden_references())

	// `containerItemId` is null for a container the caller cannot see.
	if (!it.containerItemId && source.path.at(-1)?.kind === 'hidden')
		notes.push(m.item_copy_hidden_container())
	const place: Placement = it.containerItemId
		? { locationId: null, containerItemId: it.containerItemId }
		: {
				locationId:
					it.locationId && opts.canSeeLocation(it.locationId) ? it.locationId : null,
				containerItemId: null,
			}

	let owner: OwnerValue = { ownerKind: 'household', ownerId: null }
	if (source.owner.kind === 'user') {
		const ownerId = source.owner.id && opts.canAssign(source.owner.id) ? source.owner.id : null
		if (!ownerId) notes.push(m.item_copy_owner_changed())
		owner = { ownerKind: 'user', ownerId: ownerId ?? opts.userId }
	}

	return {
		typeId: source.type.archived ? null : it.typeId,
		base: values,
		attributes,
		place,
		owner,
		visibility: it.visibility,
		notes,
		itemNames: source.references.items,
	}
}
