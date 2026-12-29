// The areas' logos: small in the app shell, large on the start pages and the login page.
import { m } from 'shared/src/paraglide/messages'
import type { Area } from '~/lib/area'

/** Also the browser tab's icon. */
export const AREA_LOGOS: Record<Area, string> = {
	hausmeister: '/favicon.svg',
	spurnase: '/spurnase.svg',
}

export function AreaLogo(props: { area: Area; size?: number }) {
	return (
		<img
			src={AREA_LOGOS[props.area]}
			alt=""
			width={props.size ?? 20}
			height={props.size ?? 20}
			class="area-logo"
		/>
	)
}

/** Heading of an area's start page. */
export function AreaTitle(props: { area: Area }) {
	return (
		<h1 class="area-title">
			<AreaLogo area={props.area} size={72} />
			{props.area === 'spurnase' ? m.area_spurnase() : m.area_hausmeister()}
		</h1>
	)
}
