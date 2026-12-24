// Outline icons from Tabler Icons (https://tabler.io/icons). Add one by importing its component and mapping a name to it.
// Keep to plain named imports: the `tablerIcons()` Vite plugin rewrites them to per-icon modules, so dev doesn't load the whole package.
import {
	IconAddressBook,
	IconArchive,
	IconArchiveOff,
	IconArmchair,
	IconArrowDown,
	IconArrowsExchange,
	IconArrowUp,
	IconAxe,
	IconBallFootball,
	IconBattery,
	IconBell,
	IconBike,
	IconBook,
	IconBottle,
	IconBox,
	IconBrandGoogle,
	IconBrush,
	IconBuilding,
	IconCamera,
	IconCar,
	IconCategory,
	IconChevronLeft,
	IconChevronRight,
	IconChevronsLeft,
	IconChevronsRight,
	IconCurrentLocation,
	IconDeviceGamepad2,
	IconDeviceLaptop,
	IconDeviceMobile,
	IconDeviceTv,
	IconDoor,
	IconDotsVertical,
	IconFileText,
	IconGripVertical,
	IconHammer,
	IconHome,
	IconHorseToy,
	IconKey,
	IconLayoutGrid,
	IconLayoutRows,
	IconList,
	IconLogout,
	IconMail,
	IconMapPin,
	IconMenu,
	IconMinus,
	IconMusic,
	IconNut,
	IconPackage,
	IconPencil,
	IconPhoto,
	IconPill,
	IconPlant,
	IconPlug,
	IconPlus,
	IconPrinter,
	IconQrcode,
	IconReceipt,
	IconScan,
	IconSearch,
	IconSettings,
	IconShirt,
	IconShoe,
	IconStairs,
	IconTags,
	IconTool,
	IconToolsKitchen2,
	IconTrash,
	IconUser,
	IconUserCheck,
	IconUserCircle,
	IconUserOff,
	IconX,
} from '@tabler/icons-solidjs'
import { type Component, splitProps } from 'solid-js'
import { Dynamic } from 'solid-js/web'

const ICONS = {
	'address-book': IconAddressBook,
	archive: IconArchive,
	'archive-off': IconArchiveOff,
	armchair: IconArmchair,
	'arrow-down': IconArrowDown,
	'arrow-up': IconArrowUp,
	'arrows-exchange': IconArrowsExchange,
	axe: IconAxe,
	'ball-football': IconBallFootball,
	battery: IconBattery,
	bell: IconBell,
	bike: IconBike,
	book: IconBook,
	bottle: IconBottle,
	box: IconBox,
	'brand-google': IconBrandGoogle,
	brush: IconBrush,
	building: IconBuilding,
	camera: IconCamera,
	car: IconCar,
	category: IconCategory,
	'chevron-left': IconChevronLeft,
	'chevron-right': IconChevronRight,
	'chevrons-left': IconChevronsLeft,
	'chevrons-right': IconChevronsRight,
	'device-gamepad-2': IconDeviceGamepad2,
	'device-laptop': IconDeviceLaptop,
	'device-mobile': IconDeviceMobile,
	'device-tv': IconDeviceTv,
	'current-location': IconCurrentLocation,
	door: IconDoor,
	'dots-vertical': IconDotsVertical,
	'file-text': IconFileText,
	receipt: IconReceipt,
	'grip-vertical': IconGripVertical,
	hammer: IconHammer,
	home: IconHome,
	'horse-toy': IconHorseToy,
	key: IconKey,
	'layout-grid': IconLayoutGrid,
	'layout-rows': IconLayoutRows,
	list: IconList,
	printer: IconPrinter,
	pencil: IconPencil,
	logout: IconLogout,
	mail: IconMail,
	'map-pin': IconMapPin,
	menu: IconMenu,
	minus: IconMinus,
	music: IconMusic,
	nut: IconNut,
	package: IconPackage,
	photo: IconPhoto,
	pill: IconPill,
	plant: IconPlant,
	plug: IconPlug,
	plus: IconPlus,
	qrcode: IconQrcode,
	scan: IconScan,
	search: IconSearch,
	settings: IconSettings,
	shirt: IconShirt,
	shoe: IconShoe,
	stairs: IconStairs,
	tags: IconTags,
	tool: IconTool,
	'tools-kitchen-2': IconToolsKitchen2,
	trash: IconTrash,
	user: IconUser,
	'user-check': IconUserCheck,
	'user-circle': IconUserCircle,
	'user-off': IconUserOff,
	x: IconX,
} as const

export type IconName = keyof typeof ICONS

/** A decorative 24×24 outline icon (aria-hidden; label the control around it). */
export function Icon(props: { name: IconName; size?: number; class?: string }) {
	const [local] = splitProps(props, ['name', 'size', 'class'])
	return (
		<Dynamic
			component={ICONS[local.name]}
			size={local.size ?? 20}
			aria-hidden="true"
			class={local.class ? `icon ${local.class}` : 'icon'}
		/>
	)
}

const components = new Map<IconName, Component<{ size?: number }>>()

/** `Icon` as a component taking only `size`, for the `icon` props of solid-components. */
export function iconOf(name: IconName): Component<{ size?: number }> {
	let component = components.get(name)
	if (!component) {
		component = (props) => <Icon name={name} size={props.size} />
		components.set(name, component)
	}
	return component
}
