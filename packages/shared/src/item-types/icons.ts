// These original type icons ship with the UI and need no download.
export const BUILTIN_TYPE_ICONS = [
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
