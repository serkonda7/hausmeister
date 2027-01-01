// The second half of an import: the entries found, on a map and as a list to tick, and saving them.
import { useQueryClient } from '@tanstack/solid-query'
import { type LinkProps, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { SITE_IMPORT_MAX, type SiteCheck } from 'shared/src/sites/constants'
import type { ImportSiteEntry, ImportSitesInput } from 'shared/src/sites/inputs'
import { createMemo, createSignal, Show } from 'solid-js'
import { BackButton } from '~/components/back-button'
import { SiteMap } from '~/components/map/site-map'
import { Button } from '~/components/ui/button'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { siteMarker } from '~/lib/sites/labels'
import { forgetMapView, keepMapView } from '~/lib/sites/map-view'
import { invalidateSites } from '~/lib/sites/queries'
import { ImportList, importRowId } from './import-list'
import type { ImportRow } from './import-parse'
import { ImportSettings, TooMany } from './import-settings'

type Taken = ImportRow & { entry: ImportSiteEntry }

const savedText = ({ count, updated }: { count: number; updated: number }) =>
	[
		count === 1 ? m.siteimport_done_one() : count && m.siteimport_done({ count }),
		updated === 1
			? m.siteimport_done_updated_one()
			: updated && m.siteimport_done_updated({ count: updated }),
	]
		.filter(Boolean)
		.join(', ')

/**
 * What the page around the preview needs to know of it: ticks, and whether it is saving.
 * `nearby`: the entries are around a known site, so the map stays where it was left.
 */
export function createSiteImport(options: { nearby?: boolean } = {}) {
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
			success: savedText,
		})
		if (r) setSaved(true)
		// Also after an error: if only the answer got lost, the entries now show as duplicates.
		await invalidateSites(qc)
		setBusy(false)
		if (!r) return
		if (options.nearby) keepMapView()
		else forgetMapView()
		await navigate({ to: '/map', replace: true })
	}
	function reset() {
		setChosen(new Map<string, boolean>())
	}
	return { chosen, choose, reset, busy, saved, save }
}

export function ImportPreview(props: {
	importer: ReturnType<typeof createSiteImport>
	rows: ImportRow[]
	/** Row id -> why it may be a duplicate. */
	duplicates: ReadonlyMap<string, string>
	hint?: string
	/** What the rows are from, as the heading; `change` goes back to choosing it. */
	source: { name: string; kind?: string; change: () => void }
	invalidText?: (count: number) => string
	/** Ticked until someone changes it, except for likely duplicates. */
	preselect?: boolean
	/** Start value, read once. */
	check: SiteCheck
	/** Where cancelling leads if there is no page before this one. */
	cancel: Pick<LinkProps, 'to' | 'params'>
}) {
	const [focused, setFocused] = createSignal<string>()
	const [check, setCheck] = createSignal(props.check)
	const [visibility, setVisibility] = createSignal<'household' | 'private'>('household')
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
	const submitText = () => {
		const count = taken().length
		return count === 1 ? m.siteimport_submit_one() : m.siteimport_submit({ count })
	}
	const tooMany = () => taken().length > SITE_IMPORT_MAX
	const markers = createMemo(() =>
		valid().map(({ id, name, entry }) => ({
			...siteMarker(id, name, { ...entry, unconfirmed: check() === 'unconfirmed' }),
			muted: skipped().has(id),
		})),
	)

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
			updates: [],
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
							{props.source.name}
						</h2>
						<p class="hint" role="status">
							{[props.source.kind, selectedText()].filter(Boolean).join(' · ')}
						</p>
					</div>
					<Button variant="link" disabled={busy()} onClick={() => props.source.change()}>
						{m.siteimport_change()}
					</Button>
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
			<ImportSettings
				check={check()}
				onCheck={setCheck}
				visibility={visibility()}
				onVisibility={setVisibility}
				disabled={busy()}
			/>
			<div class="save-bar save-bar-sticky">
				<TooMany count={taken().length} />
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
