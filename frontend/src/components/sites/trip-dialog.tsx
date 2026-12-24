// Create or change a trip.
import { formatNumber, isoDayInBerlin, parseDecimalDe } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import type { TripDetail } from 'shared/src/sites/types'
import { createSignal } from 'solid-js'
import { FormRow } from '~/components/ui/form-row'
import { Input } from '~/components/ui/input'
import { Textarea } from '~/components/ui/textarea'
import { rpc } from '~/lib/rpc'
import { field, FormDialog } from './form-dialog'
import { useSiteWrite } from './use-site-write'

export function TripDialog(props: {
	open: boolean
	onClose: () => void
	/** The trip to change; without it a new one is created. */
	trip?: TripDetail
	onCreated?: (id: string) => void
}) {
	const { write, busy } = useSiteWrite()
	const [errors, setErrors] = createSignal<{ end?: string; distance?: string }>({})

	async function submit(data: FormData) {
		const startedOn = field(data, 'startedOn')
		const endedOn = field(data, 'endedOn') || null
		const distance = field(data, 'distanceKm')
		const distanceKm = distance ? parseDecimalDe(distance) : null
		const wrong = {
			end: endedOn && endedOn < startedOn ? m.trips_end_before_start() : undefined,
			distance:
				distance && (distanceKm === null || distanceKm < 0 || distanceKm > 100_000)
					? m.trips_distance_invalid()
					: undefined,
		}
		setErrors(wrong)
		if (wrong.end || wrong.distance) return false
		const values = {
			title: field(data, 'title'),
			startedOn,
			endedOn,
			distanceKm,
			companions: field(data, 'companions') || null,
			notes: field(data, 'notes') || null,
		}
		let id: string | undefined
		const trip = props.trip
		const ok = await write(
			async () => {
				if (trip) await rpc.trips.update({ id: trip.id, version: trip.version, ...values })
				else id = (await rpc.trips.create(values)).id
			},
			{ success: trip ? m.trips_saved() : m.trips_created() },
		)
		if (!ok || !id) return ok
		// Close first: the form must be gone before navigating, or it counts as unsaved.
		props.onClose()
		props.onCreated?.(id)
		return false
	}

	return (
		<FormDialog
			open={props.open}
			onClose={() => {
				setErrors({})
				props.onClose()
			}}
			title={props.trip ? m.trips_edit() : m.trips_new()}
			submitLabel={m.common_save()}
			busy={busy()}
			onSubmit={submit}
		>
			<FormRow id="trip-title" label={m.trips_title_field()} required>
				{(a) => (
					<Input {...a} name="title" maxLength={200} value={props.trip?.title ?? ''} />
				)}
			</FormRow>
			<FormRow id="trip-start" label={m.trips_from()} required>
				{(a) => (
					<Input
						{...a}
						type="date"
						name="startedOn"
						value={props.trip?.startedOn ?? isoDayInBerlin()}
					/>
				)}
			</FormRow>
			<FormRow
				id="trip-end"
				label={m.trips_to()}
				hint={m.trips_to_hint()}
				error={errors().end}
			>
				{(a) => (
					<Input {...a} type="date" name="endedOn" value={props.trip?.endedOn ?? ''} />
				)}
			</FormRow>
			<FormRow id="trip-distance" label={m.trips_distance()} error={errors().distance}>
				{(a) => (
					<Input
						{...a}
						inputMode="decimal"
						name="distanceKm"
						value={
							props.trip?.distanceKm != null
								? formatNumber(props.trip.distanceKm, 3).replaceAll('.', '')
								: ''
						}
					/>
				)}
			</FormRow>
			<FormRow id="trip-companions" label={m.site_companions()}>
				{(a) => (
					<Input
						{...a}
						name="companions"
						maxLength={200}
						value={props.trip?.companions ?? ''}
					/>
				)}
			</FormRow>
			<FormRow id="trip-notes" label={m.site_notes()}>
				{(a) => (
					<Textarea
						{...a}
						name="notes"
						rows={3}
						maxLength={5000}
						value={props.trip?.notes ?? ''}
					/>
				)}
			</FormRow>
		</FormDialog>
	)
}
