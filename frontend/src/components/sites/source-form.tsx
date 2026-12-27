// Adds or changes a source of a site: pick an entry of the bibliography or write
// a new one, and say where in the work.
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { citationText } from 'shared/src/bibliography/citation'
import type { EntryRow } from 'shared/src/bibliography/types'
import { m } from 'shared/src/paraglide/messages'
import type { SiteSourceRow } from 'shared/src/sites/types'
import { createSignal, Show } from 'solid-js'
import { EntryDialog } from '~/components/bibliography/entry-dialog'
import { EntryFields, readEntry } from '~/components/bibliography/entry-fields'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { Input } from '~/components/ui/input'
import { QueryStatus } from '~/components/ui/query-status'
import { useFormChanges } from '~/components/unsaved-changes'
import { bibliographyQuery } from '~/lib/bibliography/queries'
import { rpc } from '~/lib/rpc'
import { actionErrorText } from '~/lib/run-action'
import { steadyData } from '~/lib/steady-data'
import { field } from './form-dialog'
import { useSiteWrite } from './use-site-write'

type Props = {
	siteId: string
	source?: SiteSourceRow
	onClose: () => void
	onCancel: () => void
}

export function SourceForm(props: Props) {
	const q = useQuery(() => bibliographyQuery())
	// Reading `data` while it is pending would suspend the page.
	const entries = steadyData({
		get data() {
			return q.isPending ? undefined : q.data
		},
	})
	return (
		<Show
			when={entries()}
			fallback={
				<div class="stack">
					<QueryStatus
						pending={q.isPending}
						error={q.isError ? actionErrorText(q.error) : undefined}
					/>
					<Button variant="outline" class="self-start" onClick={props.onCancel}>
						{m.common_cancel()}
					</Button>
				</div>
			}
		>
			{(list) => <Fields {...props} entries={list()} />}
		</Show>
	)
}

function Fields(props: Props & { entries: EntryRow[] }) {
	const { write, busy } = useSiteWrite()
	const changes = useFormChanges()
	const id = () => `source-form-${props.source?.id ?? 'new'}`
	/** From before the bibliography: saving makes its text an entry. */
	const old = () => (props.source && !props.source.entryId ? props.source : undefined)
	const [mode, setMode] = createSignal<'known' | 'new'>(
		props.entries.length && !old() ? 'known' : 'new',
	)
	const [entryId, setEntryId] = createSignal(props.source?.entryId ?? '')
	const [missing, setMissing] = createSignal(false)
	const [editing, setEditing] = createSignal(false)
	const chosen = () => props.entries.find((e) => e.id === entryId())

	/** Cites an entry that is already there instead of the new one being written. */
	function use(entry: string) {
		setEntryId(entry)
		setMissing(false)
		setMode('known')
		document.getElementById(`${id()}-entry`)?.focus()
	}

	async function submit(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault()
		const data = new FormData(e.currentTarget)
		if (mode() === 'known' && !entryId()) {
			setMissing(true)
			document.getElementById(`${id()}-entry`)?.focus()
			return
		}
		const values = {
			...(mode() === 'known' ? { entryId: entryId() } : { entry: readEntry(data) }),
			pages: field(data, 'pages') || null,
		}
		const ok = await write<unknown>(() =>
			props.source
				? rpc.sites.updateSource({ id: props.source.id, ...values })
				: rpc.sites.addSource({ siteId: props.siteId, ...values }),
		)
		if (ok) props.onClose()
	}

	return (
		<>
			<form ref={changes.ref} class="stack gap-2 inline-fields full-width" onSubmit={submit}>
				<Show when={props.entries.length}>
					<div class="stack">
						<span id={`${id()}-mode`} class="label-text label">
							{m.site_source_text()}
						</span>
						<SegmentedControl
							labelledBy={`${id()}-mode`}
							class="self-start"
							options={[
								{ value: 'known', label: m.site_source_known() },
								{ value: 'new', label: m.site_source_new() },
							]}
							value={mode()}
							onChange={setMode}
						/>
					</div>
				</Show>
				<Show
					when={mode() === 'known'}
					fallback={
						<EntryFields
							id={id()}
							initial={old() && { title: old()!.text, url: old()!.url ?? '' }}
							onUse={use}
						/>
					}
				>
					<FormRow
						id={`${id()}-entry`}
						label={m.site_source_entry()}
						error={missing() ? m.site_source_entry_missing() : undefined}
						required
					>
						{(a) => (
							<Combobox
								id={a.id}
								describedBy={a['aria-describedby']}
								invalid={a['aria-invalid']}
								name="entryId"
								options={props.entries.map((e) => ({
									value: e.id,
									label: citationText(e),
								}))}
								value={entryId()}
								onChange={(v) => {
									setEntryId(v)
									setMissing(false)
								}}
							/>
						)}
					</FormRow>
				</Show>
				<FormRow id={`${id()}-pages`} label={m.site_source_pages()}>
					{(a) => (
						<Input
							{...a}
							name="pages"
							maxLength={100}
							autocomplete="off"
							placeholder={m.site_source_pages_placeholder()}
							value={props.source?.pages ?? ''}
						/>
					)}
				</FormRow>
				<div class="cluster">
					<Button type="submit" disabled={busy()}>
						{m.common_save()}
					</Button>
					<Button variant="outline" onClick={props.onCancel}>
						{m.common_cancel()}
					</Button>
					<Show when={mode() === 'known' && chosen()?.canEdit}>
						<Button variant="ghost" onClick={() => setEditing(true)}>
							{m.bib_edit()}
						</Button>
					</Show>
				</div>
			</form>
			<EntryDialog open={editing()} entry={chosen()} onClose={() => setEditing(false)} />
		</>
	)
}
