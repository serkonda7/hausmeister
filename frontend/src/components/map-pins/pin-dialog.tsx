// Changing a pin, in a dialog on the map page. New ones have a page (routes/_authed/map.pin.tsx).
import type { MapPinRow } from 'shared/src/map-pins/types'
import { m } from 'shared/src/paraglide/messages'
import { FormDialog } from '~/components/sites/form-dialog'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { invalidateMapPins } from '~/lib/map-pins/queries'
import { rpc } from '~/lib/rpc'
import { PinFields, pinValues } from './pin-fields'

export function PinDialog(props: {
	/** Open while there is one. */
	pin: MapPinRow | undefined
	onClose: () => void
}) {
	const { write, busy } = useSiteWrite(invalidateMapPins)

	async function save(data: FormData) {
		const old = props.pin
		const { values, locationId } = pinValues(data)
		if (!old || !values) return false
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

	return (
		<FormDialog
			open={!!props.pin}
			onClose={() => props.onClose()}
			class="pin-dialog"
			title={m.mappin_edit()}
			submitLabel={m.common_save()}
			busy={busy()}
			onSubmit={save}
		>
			<PinFields pin={props.pin} />
		</FormDialog>
	)
}
