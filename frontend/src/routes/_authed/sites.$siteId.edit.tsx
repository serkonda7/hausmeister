// Edit a site (needs `edit`). When someone else saved in the meantime the input
// stays; the user sees what changed and can reload or reapply their own changes.
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, notFound, useNavigate } from '@tanstack/solid-router'
import { formatIsoDay } from 'shared/src/format'
import { parseItemsError } from 'shared/src/items/errors'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail } from 'shared/src/sites/types'
import { createSignal, For, Show, untrack } from 'solid-js'
import { createStore, unwrap } from 'solid-js/store'
import { BackButton } from '~/components/back-button'
import { isMissing, NotFoundCard } from '~/components/items/not-found'
import { PositionField } from '~/components/sites/position-field'
import { SiteDetails, SiteNameAndCategory, SiteVisibilityField } from '~/components/sites/site-form'
import {
	changedKeys,
	filledFacts,
	filledTimeline,
	focusSiteError,
	type SiteErrors,
	siteErrors,
	siteInput,
	type SiteValues,
	siteValues,
} from '~/components/sites/site-form-values'
import { Button } from '~/components/ui/button'
import { PageHeader } from '~/components/ui/page-header'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { rpc, type RpcInput } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import {
	siteAccessLabel,
	siteCategoryLabel,
	siteConditionLabel,
	siteHazardLabel,
	siteHeritageLabel,
	siteSecurityLabel,
	siteUsageLabel,
	siteVisibilityLabel,
} from '~/lib/sites/labels'
import { invalidateSites, siteQuery } from '~/lib/sites/queries'

export const Route = createFileRoute('/_authed/sites/$siteId/edit')({
	loader: async ({ context, params }) => {
		if (params.siteId.length > 64) throw notFound()
		try {
			const site = await context.queryClient.ensureQueryData(siteQuery(params.siteId))
			return { name: site.name }
		} catch (err) {
			if (isMissing(err, ['SITE_NOT_FOUND'])) throw notFound()
			throw err
		}
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: `${m.siteform_edit_title({ name: loaderData?.name ?? '' })} · ${m.area_spurnase()}`,
			},
		],
	}),
	notFoundComponent: () => <NotFoundCard kind="site" />,
	component: EditSitePage,
})

function EditSitePage() {
	const params = Route.useParams()
	const q = useQuery(() => siteQuery(params().siteId))
	return (
		<Show
			when={q.data}
			fallback={
				<Show when={q.isError}>
					<NotFoundCard kind="site" />
				</Show>
			}
		>
			{(site) => (
				<Show when={site().id} keyed>
					{(_id) => (
						<Show
							when={site().level !== 'view'}
							fallback={<p role="alert">{m.siteform_forbidden()}</p>}
						>
							{/* Not remounted by a refetch: the input stays. */}
							<EditForm initial={untrack(site)} />
						</Show>
					)}
				</Show>
			)}
		</Show>
	)
}

type Snapshot = { version: number; values: SiteValues }
const snapshotOf = (s: SiteDetail): Snapshot => ({ version: s.version, values: siteValues(s) })

const FIELDS: Record<keyof SiteValues, () => string> = {
	name: m.siteform_name,
	aliases: m.siteform_aliases,
	category: m.siteform_category,
	position: m.siteform_position,
	condition: m.siteform_condition,
	usage: m.siteform_usage,
	access: m.siteform_access,
	accessNote: m.siteform_access_note,
	hazards: m.siteform_hazards,
	hazardNote: m.siteform_hazard_note,
	security: m.siteform_security,
	checkedOn: m.siteform_checked_on,
	heritage: m.siteform_heritage,
	built: m.siteform_built,
	usedUntil: m.siteform_used_until,
	facts: m.siteform_data,
	timeline: m.site_timeline,
	summary: m.siteform_summary,
	article: m.siteform_article,
	visibility: m.site_visibility,
}

function shownValue(key: keyof SiteValues, v: SiteValues) {
	if (key === 'facts') {
		const rows = filledFacts(v.facts).map((r) => `${r.label}: ${r.value}`)
		return rows.join('; ') || '—'
	}
	if (key === 'timeline') {
		const rows = filledTimeline(v.timeline).map((r) => `${r.date}: ${r.text}`)
		return rows.join('; ') || '—'
	}
	if (key === 'hazards') return v.hazards.map(siteHazardLabel).join(', ') || '—'
	if (key === 'security') return v.security.map(siteSecurityLabel).join(', ') || '—'
	const value = v[key] as string
	if (!value) return '—'
	if (key === 'usage') return siteUsageLabel(value as never)
	if (key === 'checkedOn') return formatIsoDay(value)
	if (key === 'article') return m.siteform_article_changed()
	if (key === 'category') return siteCategoryLabel(value as never)
	if (key === 'condition') return siteConditionLabel(value as never)
	if (key === 'access') return siteAccessLabel(value as never)
	if (key === 'visibility') return siteVisibilityLabel(v.visibility)
	if (key === 'heritage') return siteHeritageLabel(value as never)
	return value
}

function EditForm(props: { initial: SiteDetail }) {
	const qc = useQueryClient()
	const navigate = useNavigate()
	const params = Route.useParams()
	const id = untrack(() => props.initial.id)
	const [snapshot, setSnapshot] = createSignal(snapshotOf(untrack(() => props.initial)))
	const [values, setValues] = createStore<SiteValues>({ ...untrack(snapshot).values })
	const [errors, setErrors] = createSignal<SiteErrors>({})
	const [busy, setBusy] = createSignal(false)
	const [saved, setSaved] = createSignal(false)
	const [conflict, setConflict] = createSignal<{
		latest: Snapshot
		theirs: (keyof SiteValues)[]
	}>()
	// The page's query keeps the sources current for the preview.
	const current = useQuery(() => siteQuery(params().siteId))

	const mine = () => changedKeys(snapshot().values, values)
	const dirty = () => !saved() && mine().length > 0
	useUnsavedChanges(dirty)

	const set = <K extends keyof SiteValues>(key: K, value: SiteValues[K]) => {
		setValues({ [key]: value })
		if (key in errors()) setErrors({ ...errors(), [key]: undefined })
	}
	const back = () => navigate({ to: '/sites/$siteId', params: { siteId: id } })

	async function save(e?: SubmitEvent) {
		e?.preventDefault()
		if (busy() || conflict()) return
		const found = siteErrors(values)
		setErrors(found)
		if (Object.keys(found).length) return focusSiteError(found)
		const keys = mine()
		if (!keys.length) return void back()

		setBusy(true)
		const r = await runAction(
			() =>
				rpc.sites.update({
					...siteInput(values, keys),
					id,
					version: snapshot().version,
				} as RpcInput<'sites', 'update'>),
			{
				success: m.item_saved(),
				onError: (err) => {
					if (parseItemsError(err).code !== 'VERSION_CONFLICT') return false
					void loadConflict()
					return true
				},
			},
		)
		setBusy(false)
		if (!r) return
		setSaved(true)
		await invalidateSites(qc)
		await back()
	}

	async function loadConflict() {
		await qc.invalidateQueries({ queryKey: siteQuery(id).queryKey })
		try {
			const latest = snapshotOf(await qc.fetchQuery(siteQuery(id)))
			setConflict({ latest, theirs: changedKeys(snapshot().values, latest.values) })
			queueMicrotask(() => document.getElementById('site-conflict')?.focus())
		} catch (err) {
			if (parseItemsError(err).code !== 'SITE_NOT_FOUND') return
			setSaved(true)
			await back()
		}
	}

	/** Drops the input and starts again from the latest version. */
	function reload() {
		const c = conflict()
		if (!c) return
		setSnapshot(c.latest)
		setValues({ ...c.latest.values })
		setConflict(undefined)
		setErrors({})
	}

	/** The own changes on top of the latest version, then save. */
	async function reapply() {
		const c = conflict()
		if (!c) return
		const own = Object.fromEntries(mine().map((k) => [k, unwrap(values)[k]]))
		setSnapshot(c.latest)
		setValues({ ...c.latest.values, ...own })
		setConflict(undefined)
		await save()
	}

	return (
		<div class="siteform stack gap-4">
			<PageHeader title={m.siteform_edit_title({ name: snapshot().values.name })} />

			<Show when={conflict()}>
				{(c) => (
					<div
						id="site-conflict"
						role="alert"
						tabIndex={-1}
						class="conflict-box focus-ring"
					>
						<p class="medium">{m.siteform_conflict_title()}</p>
						<p class="small">{m.item_conflict_body()}</p>
						<Show when={c().theirs.length}>
							<div class="stack gap-1 small">
								<p class="medium">{m.item_conflict_their_changes()}</p>
								<ul class="bullets">
									<For each={c().theirs}>
										{(key) => (
											<li class="break">
												{FIELDS[key]()}:{' '}
												{shownValue(key, c().latest.values)}
												<Show when={mine().includes(key)}>
													<span class="danger">
														{' '}
														· {m.item_conflict_both()}
													</span>
												</Show>
											</li>
										)}
									</For>
								</ul>
							</div>
						</Show>
						<div class="cluster">
							<Button onClick={() => void reapply()} disabled={busy()}>
								{m.item_conflict_reapply()}
							</Button>
							<Button variant="outline" onClick={reload} disabled={busy()}>
								{m.item_conflict_reload()}
							</Button>
						</div>
					</div>
				)}
			</Show>

			<form class="stack gap-3 inline-fields" noValidate onSubmit={save}>
				<SiteNameAndCategory values={values} set={set} errors={errors()} />
				<PositionField
					id="site-position"
					value={values.position}
					error={errors().position}
					onChange={(value) => set('position', value)}
				/>
				<SiteDetails
					values={values}
					set={set}
					errors={errors()}
					sources={current.data?.sources}
					open
				>
					<Show when={props.initial.level === 'manage'}>
						<SiteVisibilityField values={values} set={set} />
					</Show>
				</SiteDetails>
				<div class="save-bar save-bar-sticky">
					<div class="cluster gap-2">
						<Button type="submit" size="lg" disabled={busy() || !!conflict()}>
							{busy() ? m.item_saving() : m.common_save()}
						</Button>
						<BackButton to="/sites/$siteId" params={{ siteId: id }} />
						<Show when={dirty()}>
							<span class="hint" role="status">
								{m.item_unsaved()}
							</span>
						</Show>
					</div>
				</div>
			</form>
		</div>
	)
}
