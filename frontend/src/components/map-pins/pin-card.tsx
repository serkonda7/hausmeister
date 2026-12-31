// The selected pin below the map: its location, the way there, edit and delete.
import { Link } from '@tanstack/solid-router'
import type { MapPinRow } from 'shared/src/map-pins/types'
import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { distanceText } from '~/components/sites/map-text'
import { routeUrl } from '~/components/sites/position-parse'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'

export function PinCard(props: {
	pin: MapPinRow
	distance?: number
	canEdit: boolean
	onEdit: () => void
	onDelete: () => Promise<unknown>
	/** Starts the search around it; left out if that is on already. */
	onNear?: () => void
	onClose: () => void
}) {
	return (
		<section class="mappage-card" aria-label={props.pin.name}>
			<span class="mappage-cover mappage-cover-empty mappage-cover-pin">
				<Icon name={props.pin.icon} size={28} />
			</span>
			<div class="mappage-card-text stack gap-0">
				<h2 class="semibold break">{props.pin.name}</h2>
				<Show when={props.distance !== undefined}>
					<p class="fine-print">{distanceText(props.distance ?? 0)}</p>
				</Show>
				<Show when={props.pin.location}>
					{(l) => (
						<p class="small">
							{m.mappin_location()}:{' '}
							<Link
								to="/locations/$locationId"
								params={{ locationId: l().id }}
								class="link break"
							>
								{l().name}
							</Link>
						</p>
					)}
				</Show>
			</div>
			<button
				type="button"
				class="mappage-card-close focus-ring"
				aria-label={m.common_close()}
				onClick={() => props.onClose()}
			>
				<Icon name="x" size={18} />
			</button>
			<div class="mappage-card-actions">
				<a
					href={routeUrl(props.pin)}
					class={buttonVariants({ variant: 'outline' })}
					target="_blank"
					rel="noopener noreferrer"
				>
					<Icon name="route" size={18} /> {m.site_route()}
				</a>
				<Show when={props.onNear}>
					<Button
						variant="outline"
						size="icon"
						aria-label={m.sites_near_search()}
						title={m.sites_near_search()}
						onClick={() => props.onNear?.()}
					>
						<Icon name="radar" size={18} />
					</Button>
				</Show>
				<Show when={props.canEdit}>
					<Button
						variant="outline"
						size="icon"
						aria-label={m.mappin_edit()}
						title={m.mappin_edit()}
						onClick={() => props.onEdit()}
					>
						<Icon name="pencil" size={18} />
					</Button>
					<ConfirmButton
						label={m.mappin_delete()}
						ariaLabel={m.mappin_delete()}
						question={m.mappin_delete_question({ name: props.pin.name })}
						confirmLabel={m.mappin_delete()}
						variant="outline"
						size="icon"
						destructive
						onConfirm={() => props.onDelete()}
					>
						<Icon name="trash" size={18} />
					</ConfirmButton>
				</Show>
			</div>
		</section>
	)
}
