// A new entry. Name, category and position are enough; photos and "visited
// today" make it a record from on site. The entry is created first, then the
// visit and the photos: a failure there keeps the entry and offers a retry.

import { SegmentedControl } from '@serkonda7/solid-components'
import { useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import { goToLogin, isSignedOutError } from 'shared/src/error-text'
import { isoDayInBerlin } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createSignal, onCleanup, Show, untrack } from 'solid-js'
import { createStore } from 'solid-js/store'
import { uploadSitePhoto } from '~/components/attachments/upload-client'
import { PositionField, type PositionSource } from '~/components/sites/position-field'
import { formatCoordinates } from '~/components/sites/position-parse'
import { SiteDetails, SiteNameAndCategory } from '~/components/sites/site-form'
import { type PickedPhoto, SiteFormPhotos } from '~/components/sites/site-form-photos'
import {
	emptySiteValues,
	focusSiteError,
	type SiteErrors,
	siteErrors,
	siteInput,
	type SiteValues,
} from '~/components/sites/site-form-values'
import { Button, buttonVariants } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { PageHeader } from '~/components/ui/page-header'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { rpc, type RpcInput } from '~/lib/rpc'
import { actionErrorText, runAction } from '~/lib/run-action'
import { type NewSiteSearch, parseNewSiteSearch } from '~/lib/sites/list-search'
import { invalidateSites } from '~/lib/sites/queries'

export const Route = createFileRoute('/_authed/map/new')({
	validateSearch: (raw: Record<string, unknown>): NewSiteSearch => parseNewSiteSearch(raw),
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.write')) throw notFound()
	},
	head: () => ({ meta: [{ title: `${m.nav_map_add()} · ${m.app_name()}` }] }),
	component: NewSitePage,
})

function NewSitePage() {
	const search = Route.useSearch()
	const navigate = useNavigate()
	const qc = useQueryClient()

	const spot = untrack(search)
	const [values, setValues] = createStore<SiteValues>({
		...emptySiteValues(),
		position:
			spot.lat === undefined || spot.lng === undefined
				? ''
				: formatCoordinates({ lat: spot.lat, lng: spot.lng }),
	})
	const [errors, setErrors] = createSignal<SiteErrors>({})
	const [visibility, setVisibility] = createSignal<'household' | 'private'>('household')
	const [source, setSource] = createSignal<PositionSource>()
	const [visitedChoice, setVisitedChoice] = createSignal<boolean>()
	/** Unless chosen: on when the position is where the device is now. */
	const visitedToday = () => visitedChoice() ?? source() === 'device'
	const [photos, setPhotos] = createSignal<PickedPhoto[]>([])
	const [touched, setTouched] = createSignal(false)
	const [busy, setBusy] = createSignal(false)
	const [status, setStatus] = createSignal('')
	const [failure, setFailure] = createSignal<string>()
	/** Set once the entry exists: a retry never creates it again. */
	const [created, setCreated] = createSignal<{ id: string }>()
	let wantsVisit = false
	let visitId: string | undefined
	let photoTotal = 0

	onCleanup(() => {
		for (const p of photos()) URL.revokeObjectURL(p.url)
	})
	useUnsavedChanges(() => touched() && !created())

	const set = (key: keyof SiteValues, value: string) => {
		setTouched(true)
		setValues(key, value)
		if (key in errors()) setErrors({ ...errors(), [key]: undefined })
	}
	const addPhotos = (files: File[]) => {
		setTouched(true)
		setPhotos((p) => [...p, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))])
	}
	function removePhoto(index: number) {
		const p = photos()[index]
		if (p) URL.revokeObjectURL(p.url)
		setPhotos((list) => list.filter((_, i) => i !== index))
	}

	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		if (busy()) return
		if (created()) return void finish()
		const found = siteErrors(values)
		setErrors(found)
		if (Object.keys(found).length) return focusSiteError(found)

		setBusy(true)
		const r = await runAction(() =>
			rpc.sites.create({
				...(siteInput(values, Object.keys(values) as (keyof SiteValues)[]) as Omit<
					RpcInput<'sites', 'create'>,
					'visibility'
				>),
				visibility: visibility(),
			}),
		)
		setBusy(false)
		if (!r) return
		wantsVisit = visitedToday()
		photoTotal = photos().length
		setCreated({ id: r.id })
		await finish()
	}

	/** The visit and the photos still missing, then the entry's page. */
	async function finish() {
		const c = created()
		if (!c) return
		setBusy(true)
		setFailure(undefined)
		const fail = (error: unknown) => {
			if (isSignedOutError(error)) return goToLogin()
			setFailure(actionErrorText(error))
			setStatus('')
			setBusy(false)
			void invalidateSites(qc)
		}
		if (wantsVisit && !visitId) {
			try {
				visitId = (
					await rpc.sites.createVisit({ siteId: c.id, visitedOn: isoDayInBerlin() })
				).id
			} catch (error) {
				return fail(error)
			}
		}
		while (photos().length) {
			const n = photoTotal - photos().length + 1
			const progress = (percent: number) =>
				setStatus(m.siteform_uploading({ n, total: photoTotal, percent }))
			progress(0)
			const r = await uploadSitePhoto(
				c.id,
				photos()[0]!.file,
				(sent) => progress(Math.round(sent * 100)),
				visitId,
			)
			if (!r.ok) return fail(r.error)
			removePhoto(0)
		}
		setStatus('')
		await invalidateSites(qc)
		await navigate({ to: '/sites/$siteId', params: { siteId: c.id }, replace: true })
	}

	const locked = () => busy() || !!created()

	return (
		<div class="siteform stack gap-4">
			<PageHeader title={m.nav_map_add()}>
				<Link to="/map/import" class="link small">
					{m.siteimport_many()}
				</Link>
			</PageHeader>

			<Show when={created() && failure()}>
				<div role="alert" class="danger-box">
					<p class="label-text">
						{photos().length === 0
							? m.siteform_saved_visit_failed()
							: photos().length === 1
								? m.siteform_saved_photo_failed()
								: m.siteform_saved_photos_failed({ count: photos().length })}
					</p>
					<p class="error-text">{failure()}</p>
					<div class="cluster">
						<Button onClick={() => void finish()} disabled={busy()}>
							{m.attachments_retry()}
						</Button>
						<Link
							to="/sites/$siteId"
							params={{ siteId: created()!.id }}
							replace
							class={buttonVariants({ variant: 'outline' })}
						>
							{m.siteform_continue()}
						</Link>
					</div>
				</div>
			</Show>

			<form class="stack gap-3 inline-fields" noValidate onSubmit={onSubmit}>
				<SiteFormPhotos
					photos={photos()}
					disabled={locked()}
					onAdd={addPhotos}
					onRemove={removePhoto}
				/>
				<SiteNameAndCategory
					values={values}
					set={set}
					errors={errors()}
					disabled={locked()}
				/>
				<PositionField
					id="site-position"
					value={values.position}
					error={errors().position}
					disabled={locked()}
					photos={photos().map((p) => p.file)}
					onPickedPhotos={addPhotos}
					onChange={(value, from) => {
						setSource(from)
						set('position', value)
					}}
				/>
				<div class="stack">
					<span class="label-text label">{m.siteform_visit()}</span>
					<Checkbox
						class="control-row"
						label={m.siteform_visited_today()}
						checked={visitedToday()}
						disabled={locked()}
						onChange={(v) => {
							setTouched(true)
							setVisitedChoice(v)
						}}
					/>
				</div>
				<SiteDetails values={values} set={set} errors={errors()} disabled={locked()}>
					<div class="stack">
						<span id="site-visibility" class="label-text label">
							{m.site_visibility()}
						</span>
						<SegmentedControl
							labelledBy="site-visibility"
							class="self-start"
							disabled={locked()}
							options={[
								{ value: 'household', label: m.site_visibility_household() },
								{ value: 'private', label: m.site_visibility_private() },
							]}
							value={visibility()}
							onChange={(v) => {
								setTouched(true)
								setVisibility(v)
							}}
						/>
						<p class="hint">
							{visibility() === 'household'
								? m.site_share_household_hint()
								: m.siteform_private_hint()}
						</p>
					</div>
				</SiteDetails>
				<div class="save-bar save-bar-sticky">
					<div class="cluster gap-2">
						<Button type="submit" size="lg" class="grow" disabled={busy()}>
							{busy()
								? m.item_saving()
								: created()
									? m.attachments_retry()
									: m.common_save()}
						</Button>
						<Link to="/map" class={buttonVariants({ variant: 'outline', size: 'lg' })}>
							{m.common_cancel()}
						</Link>
					</div>
					<Show when={status()}>
						<p role="status" class="hint pad-top-sm">
							{status()}
						</p>
					</Show>
				</div>
			</form>
		</div>
	)
}
