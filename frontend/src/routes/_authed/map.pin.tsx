// A new pin of the family. Afterwards the map shows it.
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createSignal, untrack } from 'solid-js'
import { type PinErrors, PinFields, pinValues } from '~/components/map-pins/pin-fields'
import { AddPage } from '~/components/sites/add-page'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button, buttonVariants } from '~/components/ui/button'
import { useFormChanges } from '~/components/unsaved-changes'
import { locationsQuery } from '~/lib/items/queries'
import { invalidateMapPins } from '~/lib/map-pins/queries'
import { rpc } from '~/lib/rpc'
import { type NewSiteSearch, parseNewSiteSearch } from '~/lib/sites/list-search'

export const Route = createFileRoute('/_authed/map/pin')({
	validateSearch: (raw: Record<string, unknown>): NewSiteSearch => parseNewSiteSearch(raw),
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.write')) throw notFound()
	},
	loader: ({ context }) => {
		void context.queryClient.prefetchQuery(locationsQuery())
	},
	head: () => ({ meta: [{ title: `${m.mappin_add()} · ${m.area_spurnase()}` }] }),
	component: NewPinPage,
})

function NewPinPage() {
	const search = Route.useSearch()
	const navigate = useNavigate()
	const { write, busy } = useSiteWrite(invalidateMapPins)
	const changes = useFormChanges()
	const [errors, setErrors] = createSignal<PinErrors>({})

	const { lat, lng } = untrack(search)
	const at = lat === undefined || lng === undefined ? undefined : { lat, lng }

	async function onSubmit(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault()
		if (busy()) return
		const { values, locationId, errors: found } = pinValues(new FormData(e.currentTarget))
		setErrors(found ?? {})
		if (!values) return
		let id: string | undefined
		await write(() => rpc.mapPins.create({ ...values, locationId }), {
			done: (r) => {
				id = r.id
			},
		})
		if (!id) return
		// Saved: leaving asks nothing.
		changes.reset()
		await navigate({ to: '/map', search: { site: id }, replace: true })
	}

	return (
		<AddPage title={m.mappin_add()} spot={search()}>
			<form
				ref={changes.ref}
				class="stack gap-3 inline-fields"
				noValidate
				onSubmit={onSubmit}
			>
				<PinFields
					at={at}
					errors={errors()}
					onEdit={(key) => setErrors((old) => ({ ...old, [key]: undefined }))}
				/>
				<div class="save-bar save-bar-sticky">
					<div class="cluster gap-2">
						<Button type="submit" size="lg" class="grow" disabled={busy()}>
							{busy() ? m.item_saving() : m.common_save()}
						</Button>
						<Link to="/map" class={buttonVariants({ variant: 'outline', size: 'lg' })}>
							{m.common_cancel()}
						</Link>
					</div>
				</div>
			</form>
		</AddPage>
	)
}
