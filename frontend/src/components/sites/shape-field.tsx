// Drawing the line or outline of a part: taps on the map add points, dragging moves them.
import { m } from 'shared/src/paraglide/messages'
import {
	areaSquareMeters,
	lineMeters,
	SITE_SHAPE_POINTS_MAX,
	SITE_SHAPE_POINTS_MIN,
	type SiteShape,
} from 'shared/src/sites/shape'
import { Show, untrack } from 'solid-js'
import { type MapPoint, SiteMap } from '~/components/map/site-map'
import { Button } from '~/components/ui/button'
import { RequiredMark } from '~/components/ui/form-row'
import { distanceText } from './map-text'

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })

function areaText(squareMeters: number) {
	if (squareMeters < 10_000)
		return m.site_shape_m2({ value: number.format(Math.round(squareMeters)) })
	if (squareMeters < 1_000_000)
		return m.site_shape_ha({ value: number.format(squareMeters / 10_000) })
	return m.site_shape_km2({ value: number.format(squareMeters / 1_000_000) })
}

/** "4,2 km" or "3,1 ha" */
export const shapeSize = (shape: SiteShape) =>
	shape.kind === 'line'
		? distanceText(lineMeters(shape.points))
		: areaText(areaSquareMeters(shape.points))

export const isComplete = (shape: SiteShape) =>
	shape.points.length >= SITE_SHAPE_POINTS_MIN[shape.kind]

export function ShapeField(props: {
	id: string
	shape: SiteShape
	onChange: (points: MapPoint[]) => void
	/** Where to start drawing. */
	start: MapPoint
	/** Saving was tried: says what is missing. */
	showError: boolean
}) {
	const count = () => props.shape.points.length
	const full = () => count() >= SITE_SHAPE_POINTS_MAX
	const view = untrack(() => (count() ? ('fit' as const) : { ...props.start, zoom: 15 }))
	return (
		<div class="stack" role="group" aria-labelledby={`${props.id}-label`}>
			<span id={`${props.id}-label`} class="label-text">
				{props.shape.kind === 'line' ? m.site_shape_course() : m.site_shape_outline()}
				<RequiredMark />
			</span>
			<div class="split">
				<span role="status">
					{isComplete(props.shape)
						? shapeSize(props.shape)
						: m.site_shape_points({ count: count() })}
				</span>
				<Button
					id={`${props.id}-undo`}
					type="button"
					variant="outline"
					size="sm"
					disabled={!count()}
					onClick={() => props.onChange(props.shape.points.slice(0, -1))}
				>
					{m.site_shape_undo()}
				</Button>
			</div>
			<div class="siteform-map">
				<Show when={props.showError && !isComplete(props.shape)}>
					<p class="error-text medium" role="alert">
						{m.site_shape_incomplete({ min: SITE_SHAPE_POINTS_MIN[props.shape.kind] })}
					</p>
				</Show>
				<SiteMap view={view} parts drawing={props.shape} onDraw={props.onChange} />
				<p class="hint">
					{full()
						? m.site_shape_full({ max: SITE_SHAPE_POINTS_MAX })
						: m.site_shape_hint()}
				</p>
			</div>
		</div>
	)
}
