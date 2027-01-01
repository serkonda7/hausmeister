// The second half of an import: the entries found, on a map and as a list to tick, and saving them.
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQueryClient } from '@tanstack/solid-query'
import { type LinkProps, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { SITE_CHECKS, SITE_IMPORT_MAX, type SiteCheck } from 'shared/src/sites/constants'
import { distanceMeters } from 'shared/src/sites/distance'
import type { ImportSiteEntry, ImportSitesInput } from 'shared/src/sites/inputs'
import type { SiteListRow } from 'shared/src/sites/types'
import { createMemo, createSignal, Show } from 'solid-js'
import { BackButton } from '~/components/back-button'
import { SiteMap } from '~/components/map/site-map'
import { Button } from '~/components/ui/button'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { siteCheckLabel, siteMarker } from '~/lib/sites/labels'
import { forgetMapView } from '~/lib/sites/map-view'
import { invalidateSites } from '~/lib/sites/queries'
import { ImportList, importRowId } from './import-list'
import type { ImportRow, SiteMatch } from './import-parse'
import { SiteRows } from './site-row'

type Taken = ImportRow & { entry: ImportSiteEntry }

/** What an import adds to the sites already here. */
export type ImportExisting = {
	/** Those around the search and all that `matches` names. */
	sites: readonly SiteListRow[]
	/** The one the search started at. */
	center: SiteListRow
	/** Row id -> the site it stands for: taking the row adds its first source to it. */
	matches: ReadonlyMap<string, SiteMatch>
}

/** The pin, and for a site without a row the focus and the list entry. */
const existingId = (siteId: string) => `existing-${siteId}`

const savedText = ({ count, updated }: { count: number; updated: number }) =>
	[
		count === 1 ? m.siteimport_done_one() : count && m.siteimport_done({ count }),
		updated === 1
			? m.siteimport_done_updated_one()
			: updated && m.siteimport_done_updated({ count: updated }),
	]
		.filter(Boolean)
		.join(', ')

/** What the page around the preview needs to know of it: ticks, and whether it is saving. */
export function createSiteImport() {
	const qc = useQueryClient()
	const navigate = useNavigate()
	/** Row id -> ticked or not, for the rows someone changed. */
	const [chosen, setChosen] = createSignal<ReadonlyMap<string, boolean>>(new Map())
	/** Rows that become a new entry although a site matches. */
	const [asNew, setAsNew] = createSignal<ReadonlySet<string>>(new Set())
	const [busy, setBusy] = createSignal(false)
	const [saved, setSaved] = createSignal(false)

	const choose = (ids: Iterable<string>, take: boolean) =>
		setChosen(new Map([...chosen(), ...[...ids].map((id) => [id, take] as const)]))

	function chooseNew(id: string, take: boolean) {
		const next = new Set(asNew())
		if (take) next.add(id)
		else next.delete(id)
		setAsNew(next)
	}

	async function save(input: ImportSitesInput) {
		if (busy()) return
		setBusy(true)
		const r = await runAction(() => rpc.sites.import(input), {
			success: savedText,
		})
		if (r) setSaved(true)
		// Also after an error: if only the answer got lost, the entries now show as duplicates.
		await invalidateSites(qc)
		setBusy(false)
		if (!r) return
		forgetMapView()
		await navigate({ to: '/map', replace: true })
	}
	function reset() {
		setChosen(new Map<string, boolean>())
		setAsNew(new Set<string>())
	}
	return { chosen, choose, asNew, chooseNew, reset, busy, saved, save }
}

export function ImportPreview(props: {
	importer: ReturnType<typeof createSiteImport>
	rows: ImportRow[]
	/** Row id -> why it may be a duplicate. */
	duplicates: ReadonlyMap<string, string>
	hint?: string
	/** What the rows are from, as the heading; `change` goes back to choosing it. */
	source?: { name: string; kind?: string; change: () => void }
	invalidText?: (count: number) => string
	/** Ticked until someone changes it, except for likely duplicates. */
	preselect?: boolean
	/** Shows the sites here, too. Without it, the pins of unticked rows are grey. */
	existing?: ImportExisting
	/** Start values, read once. */
	check: SiteCheck
	visibility?: 'household' | 'private'
	/** Where cancelling leads if there is no page before this one. */
	cancel: Pick<LinkProps, 'to' | 'params'>
}) {
	const [focused, setFocused] = createSignal<string>()
	const [check, setCheck] = createSignal(props.check)
	const [visibility, setVisibility] = createSignal(props.visibility ?? 'household')
	let map: HTMLDivElement | undefined
	const busy = () => props.importer.busy()

	const valid = createMemo(() => props.rows.filter((r): r is Taken => !!r.entry))
	const match = (id: string) => props.existing?.matches.get(id)
	const isTaken = (id: string) =>
		!match(id)?.linked &&
		(props.importer.chosen().get(id) ?? (!!props.preselect && !props.duplicates.has(id)))
	/** The site a row stands for, unless it is to become a new one. */
	const siteOf = (id: string) => {
		const site = match(id)
		return site && (site.linked || !props.importer.asNew().has(id)) ? site : undefined
	}
	const taken = createMemo(() => valid().filter((r) => isTaken(r.id)))
	const created = createMemo(() => taken().filter((r) => !siteOf(r.id)))
	const updated = createMemo(() =>
		taken().flatMap(({ id, entry }) => {
			const site = siteOf(id)
			const source = entry.sources?.[0]
			return site && source?.url
				? [{ siteId: site.id, source: { text: source.text, url: source.url } }]
				: []
		}),
	)
	const updatedIds = createMemo(() => new Set(updated().map((u) => u.siteId)))
	const skipped = createMemo(
		() => new Set(props.rows.filter((r) => !isTaken(r.id)).map((r) => r.id)),
	)
	const invalidCount = () => props.rows.length - valid().length
	const selectedText = () =>
		m.siteimport_selected({
			count: taken().length,
			total: props.rows.filter((r) => !match(r.id)?.linked).length,
		})
	const submitText = () => {
		const count = created().length
		const sites = updatedIds().size
		if (count && sites) return m.siteimport_submit_both({ count, updated: sites })
		if (sites === 1) return m.siteimport_submit_update_one()
		if (sites) return m.siteimport_submit_update({ count: sites })
		return count === 1 ? m.siteimport_submit_one() : m.siteimport_submit({ count })
	}
	const tooMany = () => taken().length > SITE_IMPORT_MAX
	const markers = createMemo(() => [
		...(props.existing?.sites ?? []).map((site) => ({
			...siteMarker(existingId(site.id), site.name, site),
			unconfirmed: false,
			center: site.id === props.existing?.center.id,
			origin: updatedIds().has(site.id) ? ('update' as const) : ('existing' as const),
		})),
		// A row that stands for a site here has that site's pin.
		...valid()
			.filter((r) => !siteOf(r.id))
			.map(({ id, name, entry }) => ({
				...siteMarker(id, name, {
					...entry,
					unconfirmed: !props.existing && check() === 'unconfirmed',
				}),
				muted: !props.existing && skipped().has(id),
				origin: props.existing && ('new' as const),
			})),
	])
	const pinOf = (rowId: string | undefined) => {
		const site = rowId && siteOf(rowId)
		return site ? existingId(site.id) : rowId
	}
	/** The other sites here, which no row stands for. */
	const others = createMemo(() => {
		const withRow = new Set(valid().map((r) => siteOf(r.id)?.id))
		return (props.existing?.sites ?? []).filter(
			(s) => s.id !== props.existing?.center.id && !withRow.has(s.id),
		)
	})

	function showPin(id: string) {
		setFocused(id)
		map?.scrollIntoView({ block: 'nearest' })
	}
	function showRow(pin: string) {
		const row = valid().find((r) => pinOf(r.id) === pin)
		setFocused(row?.id ?? pin)
		document
			.getElementById(row ? importRowId(row.id) : pin)
			?.scrollIntoView({ block: 'center' })
	}
	const save = () =>
		props.importer.save({
			sites: created().map((row) => row.entry),
			updates: updated(),
			visibility: visibility(),
			unconfirmed: check() === 'unconfirmed',
		})

	return (
		<section class="page-section" aria-labelledby="siteimport-result">
			<div class="stack gap-1">
				<div class="siteimport-source">
					<div class="grow">
						<h2
							id="siteimport-result"
							tabIndex={-1}
							class="section-title break focus-ring"
						>
							{props.source?.name ?? m.siteimport_entries()}
						</h2>
						<p class="hint" role="status">
							{[props.source?.kind, selectedText()].filter(Boolean).join(' · ')}
						</p>
					</div>
					<Show when={props.source}>
						{(source) => (
							<Button
								variant="link"
								disabled={busy()}
								onClick={() => source().change()}
							>
								{m.siteimport_change()}
							</Button>
						)}
					</Show>
				</div>
				<Show when={props.hint}>{(hint) => <p class="hint">{hint()}</p>}</Show>
				<Show when={invalidCount()}>
					<p class="error-text">{props.invalidText?.(invalidCount())}</p>
				</Show>
			</div>
			<Show when={props.existing}>
				<ul class="siteimport-legend" aria-label={m.siteimport_legend()}>
					<li>{m.siteimport_new()}</li>
					<li class="origin-existing">{m.siteimport_existing()}</li>
					<li class="origin-update">{m.siteimport_updated()}</li>
				</ul>
			</Show>
			<Show when={valid().length}>
				<div ref={map} class="siteform-map siteimport-map">
					<SiteMap
						view="fit"
						markers={markers()}
						selectedId={pinOf(focused())}
						onSelect={showRow}
					/>
				</div>
			</Show>
			<ImportList
				rows={props.rows}
				duplicates={props.duplicates}
				matches={props.existing?.matches}
				asNew={props.importer.asNew()}
				onAsNew={props.importer.chooseNew}
				skipped={skipped()}
				focused={focused()}
				disabled={busy()}
				onToggle={(id, take) => props.importer.choose([id], take)}
				onFocus={showPin}
			/>
			<Show when={others().length ? props.existing : undefined}>
				{(existing) => (
					<div class="stack gap-1">
						<h3 class="section-title">{m.siteimport_others()}</h3>
						<SiteRows
							entries={others()}
							label={m.siteimport_others()}
							distance={(site) => distanceMeters(existing().center, site)}
							rowId={(site) => existingId(site.id)}
						/>
					</div>
				)}
			</Show>
			{/* Only new entries have these. */}
			<div class="inline-fields stack gap-3" hidden={!created().length && !!updated().length}>
				<div class="stack">
					<span id="siteimport-check" class="label-text label">
						{m.site_check()}
					</span>
					<SegmentedControl
						labelledBy="siteimport-check"
						class="self-start"
						disabled={busy()}
						options={SITE_CHECKS.map((c) => ({ value: c, label: siteCheckLabel(c) }))}
						value={check()}
						onChange={setCheck}
					/>
					<Show when={!props.source}>
						<p class="hint">{m.siteimport_check_state_hint()}</p>
					</Show>
				</div>
				<div class="stack">
					<span id="siteimport-visibility" class="label-text label">
						{m.site_visibility()}
					</span>
					<SegmentedControl
						labelledBy="siteimport-visibility"
						class="self-start"
						disabled={busy()}
						options={[
							{ value: 'household', label: m.site_visibility_household() },
							{ value: 'private', label: m.site_visibility_private() },
						]}
						value={visibility()}
						onChange={setVisibility}
					/>
					<Show when={!props.source}>
						<p class="hint">
							{visibility() === 'household'
								? m.site_visibility_household_hint()
								: m.siteimport_private_hint()}
						</p>
					</Show>
				</div>
			</div>
			<div class="save-bar save-bar-sticky">
				<Show when={tooMany()}>
					<p class="error-text" role="alert">
						{m.siteimport_error_too_many({
							count: taken().length,
							max: SITE_IMPORT_MAX,
						})}
					</p>
				</Show>
				<div class="cluster gap-2">
					<Button
						size="lg"
						class="grow"
						disabled={busy() || !taken().length || tooMany()}
						onClick={() => void save()}
					>
						{busy() ? m.item_saving() : submitText()}
					</Button>
					<BackButton {...props.cancel} />
				</div>
			</div>
		</section>
	)
}
