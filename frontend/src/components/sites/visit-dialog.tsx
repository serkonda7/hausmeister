// Record or change a visit. On a site page the site is given and the trip can be
// chosen or created; on a trip page the trip is given and the site is chosen
// ("add stop").
import { useQuery } from '@tanstack/solid-query'
import { formatIsoDay, isoDayInBerlin } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import type { SiteVisitRow } from 'shared/src/sites/types'
import { createSignal, Show } from 'solid-js'
import { Combobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { Input } from '~/components/ui/input'
import { Textarea } from '~/components/ui/textarea'
import { rpc } from '~/lib/rpc'
import { sitesQuery, tripsQuery } from '~/lib/sites/queries'
import { field, FormDialog } from './form-dialog'
import { useSiteWrite } from './use-site-write'

/** Not an id: the trip typed into the combobox, created when the visit is saved. */
const NEW_TRIP = 'new'

type Props = {
	open: boolean
	onClose: () => void
	/** The site visited; without it the dialog asks. */
	siteId?: string
	/** The visit to change. */
	visit?: SiteVisitRow
	/** A fixed trip (no choice shown), with the day it starts. */
	trip?: { id: string; startedOn: string }
}

export function VisitDialog(props: Props) {
	const { write, busy } = useSiteWrite()

	async function submit(data: FormData) {
		const siteId = props.siteId ?? field(data, 'siteId')
		if (!siteId) return false
		const visitedOn = field(data, 'visitedOn')
		const fields = {
			visitedOn,
			visitedAt: field(data, 'visitedAt') || null,
			companions: field(data, 'companions') || null,
			notes: field(data, 'notes') || null,
		}
		const chosen = props.trip?.id ?? field(data, 'tripId')
		const title = field(data, 'newTrip')
		let tripId = chosen === NEW_TRIP ? null : chosen || null
		let created: string | undefined
		const ok = await write(
			async () => {
				if (chosen === NEW_TRIP) {
					created ??= (await rpc.trips.create({ title, startedOn: visitedOn })).id
					tripId = created
				}
				return props.visit
					? rpc.sites.updateVisit({ id: props.visit.id, ...fields, tripId })
					: rpc.sites.createVisit({ siteId, ...fields, tripId })
			},
			{ success: props.visit ? m.site_visit_saved() : m.site_visit_added() },
		)
		return ok
	}

	return (
		<FormDialog
			open={props.open}
			onClose={props.onClose}
			title={
				props.trip
					? m.trips_stop_add()
					: props.visit
						? m.site_visit_edit()
						: m.site_visit_add()
			}
			submitLabel={m.common_save()}
			busy={busy()}
			onSubmit={submit}
		>
			<Fields {...props} />
		</FormDialog>
	)
}

function Fields(props: Props) {
	const v = props.visit
	return (
		<>
			<Show when={!props.siteId}>
				<SiteChoice />
			</Show>
			<FormRow id="visit-date" label={m.site_visit_date()} required>
				{(a) => (
					<Input
						{...a}
						type="date"
						name="visitedOn"
						value={v?.visitedOn ?? props.trip?.startedOn ?? isoDayInBerlin()}
					/>
				)}
			</FormRow>
			<FormRow id="visit-time" label={m.site_visit_time()}>
				{(a) => <Input {...a} type="time" name="visitedAt" value={v?.visitedAt ?? ''} />}
			</FormRow>
			<FormRow id="visit-companions" label={m.site_companions()}>
				{(a) => (
					<Input {...a} name="companions" maxLength={200} value={v?.companions ?? ''} />
				)}
			</FormRow>
			<FormRow id="visit-notes" label={m.site_notes()}>
				{(a) => (
					<Textarea
						{...a}
						name="notes"
						rows={3}
						maxLength={5000}
						value={v?.notes ?? ''}
					/>
				)}
			</FormRow>
			<Show when={!props.trip}>
				<TripChoice visit={v} />
			</Show>
		</>
	)
}

function SiteChoice() {
	const sites = useQuery(() => sitesQuery())
	return (
		<FormRow id="visit-site" label={m.trips_stop_site()} required>
			{(a) => (
				<Combobox
					id={a.id}
					name="siteId"
					required
					placeholder={m.trips_stop_site_pick()}
					options={(sites.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
				/>
			)}
		</FormRow>
	)
}

function TripChoice(props: { visit?: SiteVisitRow }) {
	const trips = useQuery(() => tripsQuery())
	const [value, setValue] = createSignal(props.visit?.trip?.id ?? '')
	const [newTitle, setNewTitle] = createSignal('')
	const options = () => [
		...(newTitle()
			? [{ value: NEW_TRIP, label: m.site_visit_trip_new_named({ title: newTitle() }) }]
			: []),
		...(trips.data ?? []).map((t) => ({
			value: t.id,
			label: `${t.title} · ${formatIsoDay(t.startedOn)}`,
		})),
	]
	return (
		<FormRow id="visit-trip" label={m.site_visit_trip()} hint={m.site_visit_trip_hint()}>
			{(a) => (
				<>
					<Combobox
						id={a.id}
						describedBy={a['aria-describedby']}
						name="tripId"
						value={value()}
						emptyLabel={m.site_visit_trip_none()}
						addLabel={m.site_visit_trip_new()}
						onAdd={(query) => {
							if (!query) return
							setNewTitle(query.slice(0, 200))
							setValue(NEW_TRIP)
						}}
						options={options()}
						onChange={setValue}
					/>
					<input type="hidden" name="newTrip" value={newTitle()} />
				</>
			)}
		</FormRow>
	)
}
