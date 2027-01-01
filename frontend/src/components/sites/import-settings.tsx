// What applies to every new entry of an import, and its limit.
import { SegmentedControl } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { SITE_CHECKS, SITE_IMPORT_MAX, type SiteCheck } from 'shared/src/sites/constants'
import { Show } from 'solid-js'
import { siteCheckLabel, siteVisibilityLabel } from '~/lib/sites/labels'

type Visibility = 'household' | 'private'

export function ImportSettings(props: {
	id?: string
	check: SiteCheck
	onCheck: (check: SiteCheck) => void
	visibility: Visibility
	onVisibility: (visibility: Visibility) => void
	/** Explains the choices. */
	hints?: boolean
	disabled?: boolean
}) {
	return (
		<div id={props.id} class="inline-fields stack gap-3">
			<div class="stack">
				<span id="siteimport-check" class="label-text label">
					{m.site_check()}
				</span>
				<SegmentedControl
					labelledBy="siteimport-check"
					class="self-start"
					disabled={props.disabled}
					options={SITE_CHECKS.map((c) => ({ value: c, label: siteCheckLabel(c) }))}
					value={props.check}
					onChange={(v) => props.onCheck(v)}
				/>
				<Show when={props.hints}>
					<p class="hint">{m.siteimport_check_state_hint()}</p>
				</Show>
			</div>
			<div class="stack">
				<span id="siteimport-visibility" class="label-text label">
					{m.site_visibility()}
				</span>
				<SegmentedControl
					labelledBy="siteimport-visibility"
					class="self-start"
					disabled={props.disabled}
					options={(['household', 'private'] as const).map((v) => ({
						value: v,
						label: siteVisibilityLabel(v),
					}))}
					value={props.visibility}
					onChange={(v) => props.onVisibility(v)}
				/>
				<Show when={props.hints}>
					<p class="hint">
						{props.visibility === 'household'
							? m.site_visibility_household_hint()
							: m.siteimport_private_hint()}
					</p>
				</Show>
			</div>
		</div>
	)
}

export function TooMany(props: { count: number }) {
	return (
		<Show when={props.count > SITE_IMPORT_MAX}>
			<p class="error-text" role="alert">
				{m.siteimport_error_too_many({ count: props.count, max: SITE_IMPORT_MAX })}
			</p>
		</Show>
	)
}
