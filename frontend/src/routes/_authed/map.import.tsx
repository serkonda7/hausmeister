// Preview one or more entries on the map and save the selected ones together.
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, notFound } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createSignal, Show } from 'solid-js'
import { CopyPrompt } from '~/components/ai-import/copy-prompt'
import { readMapFile } from '~/components/sites/import-map-file'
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
import { PageHeader } from '~/components/ui/page-header'
import { Textarea } from '~/components/ui/textarea'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { sitesQuery } from '~/lib/sites/queries'

export const Route = createFileRoute('/_authed/map/import')({
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.write')) throw notFound()
	},
	loader: async ({ context }) => {
		await context.queryClient.ensureQueryData(sitesQuery())
	},
	head: () => ({ meta: [{ title: `${m.siteimport_title()} · ${m.area_trespass()}` }] }),
	component: ImportPage,
})

function ImportPage() {
	const sites = useQuery(() => sitesQuery())
	const [text, setText] = createSignal('')
	const [error, setError] = createSignal<string>()
	const [fileError, setFileError] = createSignal<string>()
	/** Where the rows come from: the name of a map file, or undefined for the JSON. */
	const [fileName, setFileName] = createSignal<string>()
	const [reading, setReading] = createSignal(false)
	/** The checked text; edits drop it, so the preview never shows something else. */
	const [rows, setRows] = createSignal<ImportRow[]>()
	const importer = createSiteImport()
	const { busy, saved } = importer
	let picker!: HTMLInputElement
	useUnsavedChanges(() => !saved() && (!!text().trim() || !!rows()))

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
		importer.reset()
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
					<ImportPreview
						importer={importer}
						rows={list}
						duplicates={findDuplicates(list, sites.data ?? [])}
						hint={
							fileName() ? m.siteimport_check_hint_file() : m.siteimport_check_hint()
						}
						invalidText={(count) =>
							fileName()
								? m.siteimport_invalid_file({ count })
								: count === 1
									? m.siteimport_invalid_one()
									: m.siteimport_invalid({ count })
						}
						// Nobody has looked at the pins of a map yet.
						check={fileName() ? 'unconfirmed' : 'confirmed'}
						preselect
						cancel={{ to: '/map' }}
					/>
				)}
			</Show>
		</div>
	)
}
