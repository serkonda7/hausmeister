import { isTypeIcon, type TypeIcon } from 'shared/src/item-types/icons'
import type { IconName } from '~/components/ui/icons'

/** The Tabler icon for each stored item type icon key. */
export const TYPE_ICON_NAMES: Record<TypeIcon, IconName> = {
	box: 'box',
	book: 'book',
	tool: 'tool',
	power_tool: 'plug',
	hammer: 'hammer',
	saw: 'axe',
	screw: 'nut',
	gear: 'settings',
	battery: 'battery',
	bottle: 'bottle',
	broom: 'brush',
	shirt: 'shirt',
	shoe: 'shoe',
	laptop: 'device-laptop',
	phone: 'device-mobile',
	camera: 'camera',
	tv: 'device-tv',
	game: 'device-gamepad-2',
	toy: 'horse-toy',
	bike: 'bike',
	car: 'car',
	kitchen: 'tools-kitchen-2',
	plant: 'plant',
	music: 'music',
	sport: 'ball-football',
	document: 'file-text',
	medicine: 'pill',
	key: 'key',
}

/** Icon for a type's icon key; a box for unknown or missing keys. */
export const typeIconName = (icon: string | null | undefined): IconName =>
	TYPE_ICON_NAMES[isTypeIcon(icon) ? icon : 'box']
