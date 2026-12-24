// "Teilen": who may see a site besides its creator and admins (manage only).
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import type { SessionUser } from 'backend/src/auth/rpc'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail } from 'shared/src/sites/types'
import { createSignal, Show } from 'solid-js'
import { MultiCombobox } from '~/components/ui/combobox'
import { principalsQuery } from '~/lib/items/queries'
import { rpc } from '~/lib/rpc'
import { siteVisibilityLabel } from '~/lib/sites/labels'
import { field, FormDialog } from './form-dialog'
import { useSiteWrite } from './use-site-write'

export function ShareDialog(props: {
	site: SiteDetail
	user: SessionUser
	open: boolean
	onClose: () => void
}) {
	const { write, busy } = useSiteWrite()
	return (
		<FormDialog
			open={props.open}
			onClose={props.onClose}
			title={m.site_share_title()}
			submitLabel={m.common_save()}
			busy={busy()}
			onSubmit={(data) => {
				const visibility = field(data, 'visibility')
				const people = field(data, 'people')
				return write(
					() =>
						rpc.sites.share({
							id: props.site.id,
							version: props.site.version,
							visibility: visibility === 'private' ? 'private' : 'household',
							principalIds: people ? people.split(',') : [],
						}),
					{ success: m.site_shared() },
				)
			}}
		>
			<Fields site={props.site} user={props.user} />
		</FormDialog>
	)
}

function Fields(props: { site: SiteDetail; user: SessionUser }) {
	// Guests with the map right may not list people: they only see and remove existing grants.
	const principals = useQuery(() => ({
		...principalsQuery(),
		enabled: props.user.role !== 'guest',
	}))
	const shared = props.site.sharedWith ?? []
	const [visibility, setVisibility] = createSignal(props.site.visibility)
	const [people, setPeople] = createSignal(shared.map((p) => p.id))
	const options = () => {
		const users = principals.data?.users ?? []
		return [
			// People it is shared with who are no longer listed (e.g. disabled) stay removable.
			...shared
				.filter((p) => !users.some((u) => u.id === p.id))
				.map((p) => ({ value: p.id, label: p.displayName })),
			...users
				.filter((u) => u.id !== props.user.id || shared.some((p) => p.id === u.id))
				.map((u) => ({
					value: u.id,
					label:
						u.role === 'guest'
							? m.item_share_guest({ name: u.displayName })
							: u.displayName,
				})),
		]
	}
	return (
		<>
			<div class="stack">
				<span id="share-visibility" class="label-text">
					{m.site_visibility()}
				</span>
				<SegmentedControl
					name="visibility"
					labelledBy="share-visibility"
					class="self-start"
					options={(['household', 'private'] as const).map((v) => ({
						value: v,
						label: siteVisibilityLabel(v),
					}))}
					value={visibility()}
					onChange={setVisibility}
				/>
				<p class="hint">
					<Show
						when={visibility() === 'private'}
						fallback={m.site_share_household_hint()}
					>
						{m.site_share_private_hint()}
					</Show>
				</p>
			</div>
			<div class="stack">
				<label for="share-people" class="label-text">
					{m.site_share_people()}
				</label>
				<MultiCombobox
					id="share-people"
					describedBy="share-people-hint"
					options={options()}
					values={people()}
					onChange={setPeople}
				/>
				<input type="hidden" name="people" value={people().join(',')} />
				<p id="share-people-hint" class="hint">
					{m.site_share_people_hint()}
				</p>
			</div>
		</>
	)
}
