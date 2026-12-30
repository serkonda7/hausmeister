// These original type icons ship with the UI and need no download.
const BUILTIN_TYPE_ICONS = [
	'axe',
	'ball-football',
	'battery',
	'bike',
	'book',
	'bottle',
	'box',
	'brush',
	'camera',
	'car',
	'device-gamepad-2',
	'device-laptop',
	'device-mobile',
	'device-tv',
	'file-text',
	'hammer',
	'horse-toy',
	'key',
	'music',
	'nut',
	'pill',
	'plant',
	'plug',
	'settings',
	'shirt',
	'shoe',
	'tool',
	'tools-kitchen-2',
] as const

export type TypeIcon = (typeof BUILTIN_TYPE_ICONS)[number]

export const isBuiltinTypeIcon = (name: string): name is TypeIcon =>
	(BUILTIN_TYPE_ICONS as readonly string[]).includes(name)

export const isTypeIcon = (v: unknown): v is string =>
	typeof v === 'string' && v.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v)

/**
 * Uploaded icons are named after their content. `mono` ones have a single grey tone on a
 * transparent ground and take the text colour, `color` ones are shown as they are.
 */
export const uploadedTypeIconKind = (name: string) =>
	/^upload-(mono|color)-[0-9a-f]{32}$/.exec(name)?.[1] as 'mono' | 'color' | undefined

export const TYPE_ICON_UPLOAD_URL = '/api/v1/type-icons'
export const typeIconUrl = (name: string) => `${TYPE_ICON_UPLOAD_URL}/${encodeURIComponent(name)}`
/** For <input accept>: a hint only, the server decides by content. */
export const TYPE_ICON_ACCEPT = '.svg,image/svg+xml,image/png,image/jpeg,image/webp'
export const MAX_TYPE_ICON_BYTES = 2_000_000
