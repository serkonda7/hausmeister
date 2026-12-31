// The distance measured on the map, below it (routes/_authed/map.index.tsx).
import { m } from 'shared/src/paraglide/messages'
import { lineMeters, SITE_SHAPE_POINTS_MAX } from 'shared/src/sites/shape'
import { Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { measureText } from './measure-text'
import type { MapPoint } from './types'

export function MeasureCard(props: {
	points: MapPoint[]
	/** Where they are while one is being dragged. */
	dragged?: MapPoint[]
	onChange: (points: MapPoint[]) => void
	onDone: () => void
}) {
	const count = () => props.points.length
	return (
		<section class="mappage-card mappage-card-plain" aria-label={m.map_measure()}>
			<div class="cluster" role="status">
				<p class="semibold">{measureText(lineMeters(props.dragged ?? props.points))}</p>
				<Show when={count() < 2}>
					<p class="hint">{m.map_measure_hint()}</p>
				</Show>
				<Show when={count() >= SITE_SHAPE_POINTS_MAX}>
					<p class="hint">{m.site_shape_full({ max: SITE_SHAPE_POINTS_MAX })}</p>
				</Show>
			</div>
			<div class="cluster">
				<Button onClick={() => props.onDone()}>{m.map_measure_done()}</Button>
				<Button
					variant="outline"
					disabled={!count()}
					onClick={() => props.onChange(props.points.slice(0, -1))}
				>
					{m.site_shape_undo()}
				</Button>
				<Button variant="outline" disabled={!count()} onClick={() => props.onChange([])}>
					{m.map_measure_clear()}
				</Button>
			</div>
		</section>
	)
}
