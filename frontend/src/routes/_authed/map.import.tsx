// Preview one or more entries on the map and save the selected ones together.
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { SITE_CHECKS, type SiteCheck } from 'shared/src/sites/constants'
import type { ImportSiteEntry } from 'shared/src/sites/inputs'
import { createMemo, createSignal, Show } from 'solid-js'
import { CopyPrompt } from '~/components/ai-import/copy-prompt'
import { SiteMap } from '~/components/map/site-map'
import { ImportList, importRowId } from '~/components/sites/import-list'
import { readMapFile } from '~/components/sites/import-map-file'
import {
	findDuplicates,
	type ImportResult,
	type ImportRow,
	parseImport,
} from '~/components/sites/import-parse'
import { importPrompt } from '~/components/sites/import-prompt'
import { Button, buttonVariants } from '~/components/ui/button'
import { FormRow } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { Textarea } from '~/components/ui/textarea'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { siteCheckLabel, siteMarker } from '~/lib/sites/labels'
import { invalidateSites, sitesQuery } from '~/lib/sites/queries'

export const Route = createFileRoute('/_authed/map/import')({
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.write')) throw notFound()
	},
	loader: async ({ context }) => {
		await context.queryClient.ensureQueryData(sitesQuery())
	},
	head: () => ({ meta: [{ title: `${m.siteimport_title()} · ${m.app_name()}` }] }),
	component: ImportPage,
})

type Taken = ImportRow & { entry: ImportSiteEntry }

function ImportPage() {
	const qc = useQueryClient()
	const navigate = useNavigate()
	const sites = useQuery(() => sitesQuery())
	const [text, setText] = createSignal('')
	const [error, setError] = createSignal<string>()
	const [fileError, setFileError] = createSignal<string>()
	/** Where the rows come from: the name of a map file, or undefined for the JSON. */
	const [fileName, setFileName] = createSignal<string>()
	const [reading, setReading] = createSignal(false)
	/** The checked text; edits drop it, so the preview never shows something else. */
	const [rows, setRows] = createSignal<ImportRow[]>()
	const [skipped, setSkipped] = createSignal<ReadonlySet<string>>(new Set<string>())
	const [focused, setFocused] = createSignal<string>()
	const [visibility, setVisibility] = createSignal<'household' | 'private'>('household')
	const [check, setCheck] = createSignal<SiteCheck>('confirmed')
	const [busy, setBusy] = createSignal(false)
	const [saved, setSaved] = createSignal(false)
	let map: HTMLDivElement | undefined
	let picker!: HTMLInputElement
	useUnsavedChanges(() => !saved() && (!!text().trim() || !!rows()))

	const valid = createMemo(() => (rows() ?? []).filter((r): r is Taken => !!r.entry))
	const taken = createMemo(() => valid().filter((r) => !skipped().has(r.id)))
	const invalidCount = () => (rows()?.length ?? 0) - valid().length
	const duplicates = createMemo(() => findDuplicates(rows() ?? [], sites.data ?? []))
	const duplicateTaken = () => taken().some((r) => duplicates().has(r.id))
	const markers = createMemo(() =>
		taken().map(({ id, name, entry }) =>
			siteMarker(id, name, { ...entry, unconfirmed: check() === 'unconfirmed' }),
		),
	)

	function edit(value: string) {
		setText(value)
		setRows(undefined)
		setError(undefined)
	}

	function preview() {
		show(parseImport(text()))
	}

	async function readFile(file: File) {
		setReading(true)
		const result = await readMapFile(file)
		setReading(false)
		show(result, file.name)
	}

	function show(result: ImportResult, file?: string) {
		setSkipped(new Set<string>())
		setFocused(undefined)
		setError(undefined)
		setFileError(undefined)
		setFileName(file)
		if ('error' in result) {
			setRows(undefined)
			if (file === undefined) setError(result.error)
			else setFileError(result.error)
			document
				.getElementById(file === undefined ? 'siteimport-json' : 'siteimport-file')
				?.focus()
			return
		}
		// Nobody has looked at the pins of a map yet.
		setCheck(file === undefined ? 'confirmed' : 'unconfirmed')
		setRows(result.rows)
		queueMicrotask(() => document.getElementById('siteimport-result')?.focus())
	}

	function toggle(id: string, take: boolean) {
		const next = new Set(skipped())
		if (take) next.delete(id)
		else next.add(id)
		setSkipped(next)
		if (!take && focused() === id) setFocused(undefined)
	}

	function showPin(id: string) {
		setFocused(id)
		map?.scrollIntoView({ block: 'nearest' })
	}
	function showRow(id: string) {
		setFocused(id)
		document.getElementById(importRowId(id))?.scrollIntoView({ block: 'center' })
	}

	async function save() {
		if (busy() || !taken().length) return
		setBusy(true)
		const r = await runAction(
			() =>
				rpc.sites.import({
					sites: taken().map((row) => row.entry),
					visibility: visibility(),
					unconfirmed: check() === 'unconfirmed',
				}),
			{
				success: ({ count }) =>
					count === 1 ? m.siteimport_done_one() : m.siteimport_done({ count }),
			},
		)
		if (r) setSaved(true)
		// Also after an error: if only the answer got lost, the entries now show as duplicates.
		await invalidateSites(qc)
		setBusy(false)
		if (r) await navigate({ to: '/map' })
	}

	return (
		<div class="siteform stack gap-4">
			<PageHeader title={m.siteimport_title()} />

			<section class="page-section inline-fields" aria-labelledby="siteimport-map-title">
				<h2 id="siteimport-map-title" class="section-title">
					{m.siteimport_map_title()}
				</h2>
				<FormRow
					id="siteimport-file"
					label={m.siteimport_file()}
					hint={m.siteimport_file_hint()}
					error={fileError()}
				>
					{(a) => (
						<Button
							{...a}
							variant="outline"
							class="self-start"
							disabled={busy() || reading()}
							onClick={() => picker.click()}
						>
							<Icon name="upload" size={18} />
							<span class="break">{fileName() ?? m.siteimport_file_pick()}</span>
						</Button>
					)}
				</FormRow>
				{/* No `accept`: phones do not know the types and would grey the files out. */}
				<input
					ref={picker}
					type="file"
					class="sr-only"
					tabIndex={-1}
					aria-hidden="true"
					data-testid="siteimport-file-input"
					onChange={(e) => {
						const file = e.currentTarget.files?.[0]
						e.currentTarget.value = ''
						if (file) void readFile(file)
					}}
				/>
			</section>

			<div class="stack gap-3">
				<h2 class="section-title">{m.siteimport_ai_title()}</h2>
				<p class="hint">{m.siteimport_intro()}</p>
				<CopyPrompt prompt={importPrompt} />
			</div>

			<form
				class="stack gap-3 inline-fields"
				noValidate
				onSubmit={(e) => {
					e.preventDefault()
					preview()
				}}
			>
				<FormRow id="siteimport-json" label={m.siteimport_json()} error={error()}>
					{(a) => (
						<Textarea
							{...a}
							class="siteimport-text mono"
							spellcheck={false}
							value={text()}
							disabled={busy()}
							onInput={(e) => edit(e.currentTarget.value)}
						/>
					)}
				</FormRow>
				<Button
					type="submit"
					class="self-start"
					variant={rows() ? 'outline' : 'default'}
					disabled={busy() || !text().trim()}
				>
					{m.siteimport_preview()}
				</Button>
			</form>

			{/* Keyed: a new preview gets a new map that fits its pins. */}
			<Show when={rows()} keyed>
				{(list) => (
					<section class="page-section" aria-labelledby="siteimport-result">
						<div class="stack gap-1">
							<h2
								id="siteimport-result"
								tabIndex={-1}
								class="section-title focus-ring"
							>
								{m.siteimport_entries()}
							</h2>
							<p class="hint">
								{fileName()
									? m.siteimport_check_hint_file()
									: m.siteimport_check_hint()}
							</p>
							<Show when={invalidCount()}>
								<p class="error-text">
									{fileName()
										? m.siteimport_invalid_file({ count: invalidCount() })
										: invalidCount() === 1
											? m.siteimport_invalid_one()
											: m.siteimport_invalid({ count: invalidCount() })}
								</p>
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
						<div class="split">
							<span class="hint" role="status">
								{m.siteimport_selected({
									count: taken().length,
									total: list.length,
								})}
							</span>
							<Show when={duplicateTaken()}>
								<Button
									variant="outline"
									size="sm"
									disabled={busy()}
									onClick={() => {
										setSkipped(new Set([...skipped(), ...duplicates().keys()]))
										setFocused(undefined)
									}}
								>
									{m.siteimport_deselect_duplicates()}
								</Button>
							</Show>
						</div>
						<ImportList
							rows={list}
							duplicates={duplicates()}
							skipped={skipped()}
							focused={focused()}
							disabled={busy()}
							onToggle={toggle}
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
									options={SITE_CHECKS.map((c) => ({
										value: c,
										label: siteCheckLabel(c),
									}))}
									value={check()}
									onChange={setCheck}
								/>
								<p class="hint">{m.siteimport_check_state_hint()}</p>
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
										{
											value: 'household',
											label: m.site_visibility_household(),
										},
										{ value: 'private', label: m.site_visibility_private() },
									]}
									value={visibility()}
									onChange={setVisibility}
								/>
								<p class="hint">
									{visibility() === 'household'
										? m.site_share_household_hint()
										: m.siteimport_private_hint()}
								</p>
							</div>
						</div>
						<div class="save-bar save-bar-sticky">
							<div class="cluster gap-2">
								<Button
									size="lg"
									class="grow"
									disabled={busy() || !taken().length}
									onClick={() => void save()}
								>
									{busy()
										? m.item_saving()
										: taken().length === 1
											? m.siteimport_submit_one()
											: m.siteimport_submit({ count: taken().length })}
								</Button>
								<Link
									to="/map"
									class={buttonVariants({ variant: 'outline', size: 'lg' })}
								>
									{m.common_cancel()}
								</Link>
							</div>
						</div>
					</section>
				)}
			</Show>
		</div>
	)
}
