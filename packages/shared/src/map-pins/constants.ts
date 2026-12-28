// Pins: places of the family on the map, with only a name and an icon.
// No ArkType here: the map page imports this file.

/** Names registered in frontend/src/components/ui/icons.tsx. */
export const MAP_PIN_ICONS = [
	'home',
	'heart',
	'user',
	'building',
	'briefcase',
	'school',
	'stethoscope',
	'shopping-cart',
	'tools-kitchen-2',
	'plant',
	'car',
	'star',
	'map-pin',
] as const
export type MapPinIcon = (typeof MAP_PIN_ICONS)[number]

export const MAP_PIN_NAME_MAX = 100
