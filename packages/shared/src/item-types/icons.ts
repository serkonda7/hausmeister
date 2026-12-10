// Icons for item types: a stable English key is stored (item_types.icon); the
// UI maps it to a Tabler icon (frontend/src/lib/item-types/icons.ts).
export const TYPE_ICON_KEYS = [
	'box',
	'book',
	'tool',
	'power_tool',
	'hammer',
	'saw',
	'screw',
	'gear',
	'battery',
	'bottle',
	'broom',
	'shirt',
	'shoe',
	'laptop',
	'phone',
	'camera',
	'tv',
	'game',
	'toy',
	'bike',
	'car',
	'kitchen',
	'plant',
	'music',
	'sport',
	'document',
	'medicine',
	'key',
] as const

export type TypeIcon = (typeof TYPE_ICON_KEYS)[number]

export const isTypeIcon = (v: unknown): v is TypeIcon =>
	typeof v === 'string' && (TYPE_ICON_KEYS as readonly string[]).includes(v)
