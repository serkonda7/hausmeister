// The second half of an import: the entries found, on a map and as a list to tick, and saving them.
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQueryClient } from '@tanstack/solid-query'
import { type LinkProps, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { SITE_CHECKS, SITE_IMPORT_MAX, type SiteCheck } from 'shared/src/sites/constants'
import type { ImportSiteEntry, ImportSitesInput } from 'shared/src/sites/inputs'
import { createMemo, createSignal, Show } from 'solid-js'
import { BackButton } from '~/components/back-button'
import { SiteMap } from '~/components/map/site-map'
import type { MapMarker } from '~/components/map/types'
import { Button } from '~/components/ui/button'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { siteCheckLabel, siteMarker } from '~/lib/sites/labels'
import { forgetMapView } from '~/lib/sites/map-view'
import { invalidateSites } from '~/lib/sites/queries'
import { ImportList, importRowId } from './import-list'
import type { ImportRow } from './import-parse'

type Taken = ImportRow & { entry: ImportSiteEntry }

/** What the page around the preview needs to know of it: ticks, and whether it is saving. */
export function createSiteImport() {
	const qc = useQueryClient()
	const navigate = useNavigate()
	/** Row id -> ticked or not, for the rows someone changed. */
	const [chosen, setChosen] = createSignal<ReadonlyMap<string, boolean>>(new Map())
	const [busy, setBusy] = createSignal(false)
	const [saved, setSaved] = createSignal(false)

	const choose = (ids: Iterable<string>, take: boolean) =>
		setChosen(new Map([...chosen(), ...[...ids].map((id) => [id, take] as const)]))

	async function save(input: ImportSitesInput) {
		if (busy()) return
		setBusy(true)
		const r = await runAction(() => rpc.sites.import(input), {
			success: ({ count }) =>
				count === 1 ? m.siteimport_done_one() : m.siteimport_done({ count }),
		})
		if (r) setSaved(true)
		// Also after an error: if only the answer got lost, the entries now show as duplicates.
		await invalidateSites(qc)
		setBusy(false)
		if (!r) return
		forgetMapView()
		await navigate({ to: '/map', replace: true })
	}
	const reset = () => setChosen(new Map<string, boolean>())
	return { chosen, choose, reset, busy, saved, save }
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
	/** A pin for the place the rows are around. Without it, the pins of unticked rows are grey. */
	around?: MapMarker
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
	const isTaken = (id: string) =>
		props.importer.chosen().get(id) ?? (!!props.preselect && !props.duplicates.has(id))
	const taken = createMemo(() => valid().filter((r) => isTaken(r.id)))
	const skipped = createMemo(
		() => new Set(props.rows.filter((r) => !isTaken(r.id)).map((r) => r.id)),
	)
	const invalidCount = () => props.rows.length - valid().length
	const selectedText = () =>
		m.siteimport_selected({ count: taken().length, total: props.rows.length })
	const tooMany = () => taken().length > SITE_IMPORT_MAX
	const markers = createMemo(() => [
		...(props.around ? [props.around] : []),
		...valid().map(({ id, name, entry }) => ({
			...siteMarker(id, name, { ...entry, unconfirmed: check() === 'unconfirmed' }),
			muted: !props.around && skipped().has(id),
		})),
	])

	function showPin(id: string) {
		setFocused(id)
		map?.scrollIntoView({ block: 'nearest' })
	}
	function showRow(id: string) {
		setFocused(id)
		document.getElementById(importRowId(id))?.scrollIntoView({ block: 'center' })
	}
	const save = () =>
		props.importer.save({
			sites: taken().map((row) => row.entry),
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
			<Show when={valid().length}>
				<div ref={map} class="siteform-map siteimport-map">
					<SiteMap
						view="fit"
						markers={markers()}
						selectedId={focused()}
						onSelect={showRow}
					/>
				</div>
			</Show>
			<ImportList
				rows={props.rows}
				duplicates={props.duplicates}
				skipped={skipped()}
				focused={focused()}
				disabled={busy()}
				onToggle={(id, take) => props.importer.choose([id], take)}
				onFocus={showPin}
			/>
			<div class="inline-fields stack gap-3">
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
						{busy()
							? m.item_saving()
							: taken().length === 1
								? m.siteimport_submit_one()
								: m.siteimport_submit({ count: taken().length })}
					</Button>
					<BackButton {...props.cancel} />
				</div>
			</div>
		</section>
	)
}
