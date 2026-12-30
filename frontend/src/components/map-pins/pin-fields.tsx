// The inputs of a pin, shared by /map/pin and the dialog that changes one. They
// are uncontrolled and named; `pinValues` reads them from the submitted form.
import { MAP_PIN_ICONS, MAP_PIN_NAME_MAX, type MapPinIcon } from 'shared/src/map-pins/constants'
import type { MapPinRow } from 'shared/src/map-pins/types'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, untrack } from 'solid-js'
import { LocationSelect } from '~/components/items/location-picker'
import { field } from '~/components/sites/form-dialog'
import { PositionField } from '~/components/sites/position-field'
import {
	type Coordinates,
	formatCoordinates,
	parseCoordinates,
} from '~/components/sites/position-parse'
import { Combobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { mapPinIconLabel } from '~/lib/map-pins/labels'

export type PinErrors = { name?: string; position?: string }

/** The values to save, or what is wrong with them; the first field with an error gets the focus. */
export function pinValues(data: FormData) {
	const name = field(data, 'name')
	const position = field(data, 'position')
	const at = parseCoordinates(position)
	if (name && at) {
		return {
			values: { name, icon: field(data, 'icon') as MapPinIcon, ...at },
			locationId: field(data, 'location') || null,
		}
	}
	const errors: PinErrors = {
		name: name ? undefined : m.siteform_name_required(),
		position: at
			? undefined
			: position
				? m.siteform_position_invalid()
				: m.siteform_position_required(),
	}
	document.getElementById(name ? 'pin-position' : 'pin-name')?.focus()
	return { errors }
}

export function PinFields(props: {
	/** Start values, read once: the pin to change, or perhaps a spot for a new one. */
	pin?: MapPinRow
	at?: Coordinates
	errors?: PinErrors
	/** The error of this field no longer applies. */
	onEdit?: (key: keyof PinErrors) => void
}) {
	const pin = untrack(() => props.pin)
	const start = pin ?? untrack(() => props.at)
	const [position, setPosition] = createSignal(start ? formatCoordinates(start) : '')
	const [location, setLocation] = createSignal(pin?.location?.id ?? null)
	return (
		<>
			<FormRow
				id="pin-name"
				label={m.siteform_name()}
				hint={m.mappin_name_hint()}
				error={props.errors?.name}
				required
			>
				{(a) => (
					<Input
						{...a}
						name="name"
						maxLength={MAP_PIN_NAME_MAX}
						autocomplete="off"
						value={pin?.name ?? ''}
						onInput={() => props.onEdit?.('name')}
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
			<FormRow id="pin-location" label={m.mappin_location()}>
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
			<PositionField
				id="pin-position"
				value={position()}
				error={props.errors?.position}
				onChange={(value) => {
					setPosition(value)
					props.onEdit?.('position')
				}}
			/>
			{/* Read on submit, and by the unsaved-changes check. */}
			<input type="hidden" name="location" value={location() ?? ''} />
			<input type="hidden" name="position" value={position()} />
		</>
	)
}
