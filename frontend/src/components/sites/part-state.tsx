// What a part says beyond its note: who may go in and what is dangerous there.
import { m } from 'shared/src/paraglide/messages'
import type { SitePartRow } from 'shared/src/sites/types'
import { Show } from 'solid-js'
import { Icon } from '~/components/ui/icons'
import { siteAccessLabel, siteHazardLabel } from '~/lib/sites/labels'

/** Spans only: in `SitePartList` it sits inside a button. */
export function PartState(props: { part: Pick<SitePartRow, 'access' | 'hazards'> }) {
	return (
		<>
			<Show when={props.part.access}>
				{(a) => <span class="small part-state">{siteAccessLabel(a())}</span>}
			</Show>
			<Show when={props.part.hazards.length}>
				<span class="small part-state break part-hazards">
					<Icon name="alert-triangle" class="icon-inline" size={16} />
					<span class="sr-only">{m.site_hazards()}: </span>
					{props.part.hazards.map(siteHazardLabel).join(' · ')}
				</span>
			</Show>
		</>
	)
}
