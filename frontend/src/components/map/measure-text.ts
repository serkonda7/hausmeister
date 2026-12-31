import { m } from 'shared/src/paraglide/messages'

const km = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Finer than `distanceText`: whole metres, then kilometres with two decimals. */
export function measureText(meters: number) {
	const whole = Math.round(meters)
	return whole < 1000
		? m.mappage_distance_m({ value: whole })
		: m.mappage_distance_km({ value: km.format(meters / 1000) })
}
