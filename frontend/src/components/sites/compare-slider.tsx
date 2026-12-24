import { m } from 'shared/src/paraglide/messages'
// Then and now over each other; the range input moves the dividing line.
import { sitePhotoUrl } from 'shared/src/sites/constants'
import type { SitePhotoRow } from 'shared/src/sites/types'
import { createSignal } from 'solid-js'

type Side = Pick<SitePhotoRow, 'id' | 'dated'>

export function CompareSlider(props: {
	then: Side
	now: Side
	name: string
	/** Where the pictures come from (default: the signed-in route). */
	photoUrl?: (id: string) => string
}) {
	const url = (id: string) => (props.photoUrl ?? sitePhotoUrl)(id)
	const [split, setSplit] = createSignal(50)
	const thenLabel = () => props.then.dated || m.site_compare_then()
	const nowLabel = () => props.now.dated || m.site_compare_now()
	return (
		<div class="compare" style={{ '--split': `${split()}%` }}>
			<img
				src={url(props.now.id)}
				alt={m.site_compare_alt({ name: props.name, when: nowLabel() })}
			/>
			<img
				class="compare-then"
				src={url(props.then.id)}
				alt={m.site_compare_alt({ name: props.name, when: thenLabel() })}
			/>
			<span class="compare-label compare-label-then" aria-hidden="true">
				{thenLabel()}
			</span>
			<span class="compare-label compare-label-now" aria-hidden="true">
				{nowLabel()}
			</span>
			<span class="compare-line" aria-hidden="true">
				<span class="compare-handle" />
			</span>
			<input
				type="range"
				min="0"
				max="100"
				step="1"
				value={split()}
				aria-label={m.site_compare_label()}
				aria-valuetext={m.site_compare_value({ percent: split(), when: thenLabel() })}
				onInput={(e) => setSplit(e.currentTarget.valueAsNumber)}
			/>
		</div>
	)
}
