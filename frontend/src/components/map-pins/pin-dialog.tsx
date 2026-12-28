// Creating or changing a pin, in a dialog on the map page.
import { MAP_PIN_ICONS, MAP_PIN_NAME_MAX, type MapPinIcon } from 'shared/src/map-pins/constants'
import type { MapPinRow } from 'shared/src/map-pins/types'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, untrack } from 'solid-js'
import { LocationSelect } from '~/components/items/location-picker'
import { field, FormDialog } from '~/components/sites/form-dialog'
import { PositionField } from '~/components/sites/position-field'
import {
	type Coordinates,
	formatCoordinates,
	parseCoordinates,
} from '~/components/sites/position-parse'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Combobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { mapPinIconLabel } from '~/lib/map-pins/labels'
import { invalidateMapPins } from '~/lib/map-pins/queries'
import { rpc } from '~/lib/rpc'

/** What the dialog starts with: the pin to change, or perhaps a spot for a new one. */
export type PinDraft = { pin?: MapPinRow; at?: Coordinates }

export function PinDialog(props: {
	/** Open while there is one. */
	draft: PinDraft | undefined
	onClose: () => void
	onCreated: (id: string) => void
}) {
	const { write, busy } = useSiteWrite(invalidateMapPins)
	const pin = () => props.draft?.pin
	/** Set once a new pin is saved, until the dialog has closed. */
	let created: string | undefined

	async function save(data: FormData) {
		const at = parseCoordinates(field(data, 'position'))
		const name = field(data, 'name')
		if (!at || !name) {
			document.getElementById(name ? 'pin-position' : 'pin-name')?.focus()
			return false
		}
		const values = { name, icon: field(data, 'icon') as MapPinIcon, ...at }
		const locationId = field(data, 'location') || null
		const old = pin()
		if (old) {
			// A linked location this user can't see looks like none: leave it alone.
			const moved = locationId !== (old.location?.id ?? null)
			return write(
				() =>
					rpc.mapPins.update({
						id: old.id,
						version: old.version,
						...values,
						...(moved ? { locationId } : {}),
					}),
				{ onConflict: () => props.onClose() },
			)
		}
		return write(() => rpc.mapPins.create({ ...values, locationId }), {
			done: (r) => {
				created = r.id
			},
		})
	}

	// Only after closing: selecting the pin navigates, which an open form would question.
	function close() {
		const id = created
		created = undefined
		props.onClose()
		if (id) props.onCreated(id)
	}

	return (
		<FormDialog
			open={!!props.draft}
			onClose={close}
			title={pin() ? m.mappin_edit() : m.mappin_add()}
			submitLabel={m.common_save()}
			busy={busy()}
			onSubmit={save}
		>
			<PinFields draft={props.draft ?? {}} />
		</FormDialog>
	)
}

/** Mounted with each opening of the dialog. */
function PinFields(props: { draft: PinDraft }) {
	const { pin, at } = untrack(() => props.draft)
	const start = pin ?? at
	const [position, setPosition] = createSignal(start ? formatCoordinates(start) : '')
	const [location, setLocation] = createSignal(pin?.location?.id ?? null)
	return (
		<>
			<FormRow id="pin-name" label={m.siteform_name()} hint={m.mappin_name_hint()} required>
				{(a) => (
					<Input
						{...a}
						name="name"
						maxLength={MAP_PIN_NAME_MAX}
						autocomplete="off"
						value={pin?.name ?? ''}
					/>
				)}
			</FormRow>
			<FormRow id="pin-icon" label={m.mappin_icon()} required>
				{(a) => (
					<Combobox
						id={a.id}
						name="icon"
						required
						defaultValue={pin?.icon ?? 'home'}
						options={MAP_PIN_ICONS.map((i) => ({
							value: i,
							label: mapPinIconLabel(i),
							icon: iconOf(i),
						}))}
					/>
				)}
			</FormRow>
			<FormRow id="pin-location" label={m.mappin_location()} hint={m.mappin_location_hint()}>
				{(a) => (
					<LocationSelect
						id={a.id}
						describedBy={a['aria-describedby']}
						value={location()}
						onChange={setLocation}
						noneLabel={m.mappin_location_none()}
					/>
				)}
			</FormRow>
			<PositionField id="pin-position" value={position()} onChange={setPosition} />
			{/* Read on submit, and by the unsaved-changes check. */}
			<input type="hidden" name="location" value={location() ?? ''} />
			<input type="hidden" name="position" value={position()} />
		</>
	)
}
