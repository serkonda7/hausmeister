// Preview one or more entries on the map and save the selected ones together.
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, notFound } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { MAP_LINK_MAX } from 'shared/src/sites/constants'
import { createSignal, Show } from 'solid-js'
import { CopyPrompt } from '~/components/ai-import/copy-prompt'
import { parseKml, readMapFile } from '~/components/sites/import-map-file'
import {
	findDuplicates,
	type ImportResult,
	type ImportRow,
	parseImport,
} from '~/components/sites/import-parse'
import { createSiteImport, ImportPreview } from '~/components/sites/import-preview'
import { importPrompt } from '~/components/sites/import-prompt'
import { Button } from '~/components/ui/button'
import { FormRow } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { PageHeader } from '~/components/ui/page-header'
import { Textarea } from '~/components/ui/textarea'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { rpc } from '~/lib/rpc'
import { actionErrorText, runAction } from '~/lib/run-action'
import { sitesQuery } from '~/lib/sites/queries'

/** Where the rows come from, and the field that shows its errors. */
type Source = 'link' | 'file' | 'json'

export const Route = createFileRoute('/_authed/map/import')({
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.write')) throw notFound()
	},
	loader: async ({ context }) => {
		await context.queryClient.ensureQueryData(sitesQuery())
	},
	head: () => ({ meta: [{ title: `${m.siteimport_title()} · ${m.area_spurnase()}` }] }),
	component: ImportPage,
})

function ImportPage() {
	const sites = useQuery(() => sitesQuery())
	const [text, setText] = createSignal('')
	const [link, setLink] = createSignal('')
	const [error, setError] = createSignal<{ source: Source; text: string }>()
	const [source, setSource] = createSignal<Source>('json')
	const [fileName, setFileName] = createSignal<string>()
	/** The map being read. */
	const [reading, setReading] = createSignal<'link' | 'file'>()
	/** The checked text; edits drop it, so the preview never shows something else. */
	const [rows, setRows] = createSignal<ImportRow[]>()
	const importer = createSiteImport()
	const { saved } = importer
	const busy = () => importer.busy() || !!reading()
	const errorOf = (of: Source) => (error()?.source === of ? error()?.text : undefined)
	const fromMap = () => source() !== 'json'
	let picker!: HTMLInputElement
	useUnsavedChanges(() => !saved() && (!!text().trim() || !!rows()))

	function edit(value: string) {
		setText(value)
		setRows(undefined)
		setError(undefined)
	}

	function preview() {
		show('json', parseImport(text()))
	}

	async function readFile(file: File) {
		setReading('file')
		const result = await readMapFile(file)
		setReading(undefined)
		setFileName(file.name)
		show('file', result)
	}

	async function readLink() {
		setReading('link')
		let failed: string | undefined
		const map = await runAction(() => rpc.sites.mapLink({ link: link() }), {
			onError: (err) => {
				failed = actionErrorText(err)
				return true
			},
		})
		setReading(undefined)
		if (map) show('link', parseKml(map.kml))
		else if (failed) show('link', { error: failed })
	}

	function show(from: Source, result: ImportResult) {
		importer.reset()
		setError(undefined)
		setSource(from)
		if (from !== 'file') setFileName(undefined)
		if ('error' in result) {
			setRows(undefined)
			setError({ source: from, text: result.error })
			document.getElementById(`siteimport-${from}`)?.focus()
			return
		}
		setRows(result.rows)
		queueMicrotask(() => document.getElementById('siteimport-result')?.focus())
	}

	return (
		<div class="siteform stack gap-4">
			<PageHeader title={m.siteimport_title()} />

			<section class="page-section inline-fields" aria-labelledby="siteimport-map-title">
				<h2 id="siteimport-map-title" class="section-title">
					{m.siteimport_map_title()}
				</h2>
				<form
					class="stack gap-3"
					noValidate
					onSubmit={(e) => {
						e.preventDefault()
						if (link().trim() && !busy()) void readLink()
					}}
				>
					<FormRow
						id="siteimport-link"
						label={m.siteimport_link()}
						hint={m.siteimport_link_hint()}
						error={errorOf('link')}
					>
						{(a) => (
							<Input
								{...a}
								inputMode="url"
								autocomplete="off"
								maxLength={MAP_LINK_MAX}
								placeholder="https://maps.app.goo.gl/…"
								value={link()}
								disabled={busy()}
								onInput={(e) => setLink(e.currentTarget.value)}
							/>
						)}
					</FormRow>
					<Button type="submit" class="self-start" disabled={busy() || !link().trim()}>
						{reading() === 'link'
							? m.siteimport_link_loading()
							: m.siteimport_link_load()}
					</Button>
				</form>
				<FormRow
					id="siteimport-file"
					label={m.siteimport_file()}
					hint={m.siteimport_file_hint()}
					error={errorOf('file')}
				>
					{(a) => (
						<Button
							{...a}
							variant="outline"
							class="self-start"
							disabled={busy()}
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
				<FormRow id="siteimport-json" label={m.siteimport_json()} error={errorOf('json')}>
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
					<ImportPreview
						importer={importer}
						rows={list}
						duplicates={findDuplicates(list, sites.data ?? [])}
						hint={
							fromMap() ? m.siteimport_check_hint_file() : m.siteimport_check_hint()
						}
						invalidText={(count) =>
							fromMap()
								? m.siteimport_invalid_file({ count })
								: count === 1
									? m.siteimport_invalid_one()
									: m.siteimport_invalid({ count })
						}
						// Nobody has looked at the pins of a map yet.
						check={fromMap() ? 'unconfirmed' : 'confirmed'}
						preselect
						cancel={{ to: '/map' }}
					/>
				)}
			</Show>
		</div>
	)
}
