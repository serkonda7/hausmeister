// Import entries in two steps: choose a source, then check what was found and save the ticked ones.
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, notFound } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { MAP_LINK_MAX } from 'shared/src/sites/constants'
import { createMemo, createSignal, Match, Show, Switch } from 'solid-js'
import { CopyPrompt } from '~/components/ai-import/copy-prompt'
import { BackButton } from '~/components/back-button'
import { AddPage } from '~/components/sites/add-page'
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
import { Textarea } from '~/components/ui/textarea'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { rpc } from '~/lib/rpc'
import { actionErrorText, runAction } from '~/lib/run-action'
import { sitesQuery } from '~/lib/sites/queries'

/** Where the rows come from; its field is `siteimport-<source>`. */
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
	const [source, setSource] = createSignal<Source>('link')
	const [link, setLink] = createSignal('')
	const [file, setFile] = createSignal<File>()
	const [text, setText] = createSignal('')
	const [error, setError] = createSignal<{ source: Source; text: string }>()
	const [reading, setReading] = createSignal(false)
	/** What was found; while there is something, it replaces the choice of the source. */
	const [found, setFound] = createSignal<{ rows: ImportRow[]; name: string }>()
	const importer = createSiteImport()
	const { saved } = importer
	const errorOf = (of: Source) => (error()?.source === of ? error()?.text : undefined)
	const fromMap = () => source() !== 'json'
	let picker!: HTMLInputElement
	useUnsavedChanges(() => !saved() && (!!text().trim() || !!found()))

	const focusSoon = (id: string) => queueMicrotask(() => document.getElementById(id)?.focus())

	async function read(from: Source): Promise<ImportResult> {
		if (from === 'json') {
			return text().trim() ? parseImport(text()) : { error: m.siteimport_json_missing() }
		}
		if (from === 'file') {
			const picked = file()
			return picked ? readMapFile(picked) : { error: m.siteimport_file_missing() }
		}
		if (!link().trim()) return { error: m.siteimport_link_missing() }
		let failed = ''
		const map = await runAction(() => rpc.sites.mapLink({ link: link() }), {
			onError: (err) => {
				failed = actionErrorText(err)
				return true
			},
		})
		return map ? parseKml(map.kml) : { error: failed }
	}

	const nameOf = (from: Source) =>
		from === 'json'
			? m.siteimport_ai_title()
			: from === 'file'
				? (file()?.name ?? '')
				: m.siteimport_link()

	async function next(e: SubmitEvent) {
		e.preventDefault()
		if (reading()) return
		const from = source()
		setError(undefined)
		setReading(true)
		const result = await read(from)
		setReading(false)
		if ('error' in result) {
			setError({ source: from, text: result.error })
			return focusSoon(`siteimport-${from}`)
		}
		importer.reset()
		setFound({ rows: result.rows, name: result.name || nameOf(from) })
		focusSoon('siteimport-result')
	}

	/** Back to the source; what was entered is still there. */
	function change() {
		setFound(undefined)
		focusSoon(`siteimport-${source()}`)
	}

	/** Under the name, unless that already says it. */
	const kindOf = (name: string) => {
		const label = { link: m.siteimport_link(), file: m.siteimport_file(), json: '' }[source()]
		return label === name ? '' : label
	}

	const sourceForm = () => (
		<form class="stack gap-3 inline-fields" noValidate onSubmit={next}>
			<SegmentedControl
				ariaLabel={m.siteimport_source_label()}
				layout="grid"
				disabled={reading()}
				options={[
					{ value: 'link', label: m.siteimport_source_link() },
					{ value: 'file', label: m.siteimport_source_file() },
					{ value: 'json', label: m.siteimport_source_ai() },
				]}
				value={source()}
				onChange={setSource}
			/>
			<Switch>
				<Match when={source() === 'link'}>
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
								placeholder="maps.app.goo.gl/…"
								value={link()}
								disabled={reading()}
								onInput={(e) => {
									setLink(e.currentTarget.value)
									setError(undefined)
								}}
							/>
						)}
					</FormRow>
				</Match>
				<Match when={source() === 'file'}>
					<FormRow
						id="siteimport-file"
						label={m.siteimport_file()}
						hint={m.siteimport_file_hint()}
						error={errorOf('file')}
					>
						{(a) => (
							<Button
								{...a}
								variant="secondary"
								class="siteimport-file"
								disabled={reading()}
								onClick={() => picker.click()}
							>
								<Icon name="upload" size={18} />
								<span class="break">
									{file()?.name ?? m.siteimport_file_pick()}
								</span>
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
							const picked = e.currentTarget.files?.[0]
							e.currentTarget.value = ''
							if (!picked) return
							setFile(picked)
							setError(undefined)
						}}
					/>
				</Match>
				<Match when={source() === 'json'}>
					<div class="stack">
						<span class="label-text label">{m.siteimport_prompt_label()}</span>
						<CopyPrompt prompt={importPrompt} />
						<p class="hint">{m.siteimport_intro()}</p>
					</div>
					<FormRow
						id="siteimport-json"
						label={m.siteimport_json()}
						error={errorOf('json')}
					>
						{(a) => (
							<Textarea
								{...a}
								class="siteimport-text mono"
								rows={4}
								spellcheck={false}
								placeholder={m.siteimport_json_placeholder()}
								value={text()}
								disabled={reading()}
								onInput={(e) => {
									setText(e.currentTarget.value)
									setError(undefined)
								}}
							/>
						)}
					</FormRow>
				</Match>
			</Switch>
			<div class="save-bar save-bar-sticky">
				<div class="cluster gap-2">
					<Button type="submit" size="lg" class="grow" disabled={reading()}>
						{reading() ? m.siteimport_link_loading() : m.siteimport_next()}
					</Button>
					<BackButton to="/map" />
				</div>
			</div>
		</form>
	)

	return (
		<AddPage title={m.siteimport_title()}>
			<Show when={found()} keyed fallback={sourceForm()}>
				{({ rows, name }) => {
					// Compares every pair, and each row asks for the result several times.
					const duplicates = createMemo(() => findDuplicates(rows, sites.data ?? []))
					return (
						<ImportPreview
							importer={importer}
							rows={rows}
							duplicates={duplicates()}
							source={{ name, kind: kindOf(name), change }}
							// Of a map only the category is guessed; an AI may have made up everything.
							hint={fromMap() ? undefined : m.siteimport_check_hint()}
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
					)
				}}
			</Show>
		</AddPage>
	)
}
