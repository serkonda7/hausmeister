// What an AI found out about a site, next to what the entry says now: tick what to take.
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail } from 'shared/src/sites/types'
import { createMemo, createSignal, For, type JSX, Show } from 'solid-js'
import { BackButton } from '~/components/back-button'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import type { RpcInput } from '~/lib/rpc'
import { siteAccessLabel, siteHazardLabel } from '~/lib/sites/labels'
import { formatCoordinates } from './position-parse'
import { TextDiff } from './text-diff'
import { citedIn, type SiteChanges } from './update-parse'

export const UPDATE_RESULT_ID = 'siteupdate-result'

export function UpdateChanges(props: {
	site: SiteDetail
	changes: SiteChanges
	busy: boolean
	/** Back to the answer. */
	onChange: () => void
	onSave: (input: RpcInput<'sites', 'extend'>) => void
}) {
	/** Change id -> ticked or not, for the ones someone changed. */
	const [chosen, setChosen] = createSignal<ReadonlyMap<string, boolean>>(new Map())
	const toggle = (id: string, take: boolean) => setChosen(new Map([...chosen(), [id, take]]))
	const isTaken = (c: { id: string; blind?: boolean }) => chosen().get(c.id) ?? !c.blind

	const fields = createMemo(() => props.changes.fields.filter(isTaken))
	/** A text to be saved never cites a source that isn't there. */
	const needed = createMemo(() => new Set(fields().flatMap((c) => citedIn(c.set))))
	const sources = createMemo(() =>
		props.changes.sources.filter((s) => needed().has(s.source.number) || isTaken(s)),
	)
	const parts = createMemo(() => props.changes.parts.filter(isTaken))
	const count = () => fields().length + sources().length + parts().length
	const total = () =>
		props.changes.fields.length + props.changes.sources.length + props.changes.parts.length

	const save = () =>
		props.onSave({
			id: props.site.id,
			version: props.site.version,
			...Object.assign({}, ...fields().map((c) => c.set)),
			sources: sources().map((s) => s.source),
			parts: parts().map((p) => p.part),
		})

	const Row = (row: {
		id: string
		label: string
		needed?: boolean
		blind?: boolean
		children: JSX.Element
	}) => (
		<li class="siteupdate-row stack gap-1">
			<Checkbox
				label={<span class="medium">{row.label}</span>}
				checked={row.needed || isTaken(row)}
				disabled={props.busy || row.needed}
				onChange={(take) => toggle(row.id, take)}
			/>
			{row.children}
		</li>
	)

	return (
		<section class="page-section" aria-labelledby={UPDATE_RESULT_ID}>
			<div class="stack gap-1">
				<div class="siteimport-source">
					<div class="grow">
						<h2 id={UPDATE_RESULT_ID} tabIndex={-1} class="section-title focus-ring">
							{m.siteupdate_changes()}
						</h2>
						<p class="hint" role="status">
							{m.siteimport_selected({ count: count(), total: total() })}
						</p>
					</div>
					<Button variant="link" disabled={props.busy} onClick={() => props.onChange()}>
						{m.siteimport_change()}
					</Button>
				</div>
				<p class="hint">{m.siteimport_check_hint()}</p>
			</div>
			<ul class="divided" aria-labelledby={UPDATE_RESULT_ID}>
				<For each={props.changes.fields}>
					{(change) => (
						<Row id={change.id} label={change.label} blind={change.blind}>
							<TextDiff before={change.before} after={change.after} />
							<Show when={change.note}>
								<p class="fine-print">{change.note}</p>
							</Show>
							<Show when={change.blind}>
								<p class="hint">{m.siteupdate_blind()}</p>
							</Show>
						</Row>
					)}
				</For>
				<For each={props.changes.sources}>
					{({ id, source }) => (
						<Row
							id={id}
							label={m.siteupdate_new_source({ number: source.number })}
							needed={needed().has(source.number)}
						>
							<p class="small break">{source.text}</p>
							<Show when={source.url}>
								{(url) => (
									<a
										href={url()}
										class="link small break-all"
										target="_blank"
										rel="noopener noreferrer"
									>
										{url()}
									</a>
								)}
							</Show>
							<Show when={needed().has(source.number)}>
								<p class="hint">{m.siteupdate_source_needed()}</p>
							</Show>
						</Row>
					)}
				</For>
				<For each={props.changes.parts}>
					{({ id, part }) => (
						<Row id={id} label={`${m.siteupdate_new_part()}: ${part.name}`}>
							<Show when={part.note}>
								<p class="small break">{part.note}</p>
							</Show>
							<p class="fine-print break">
								{[
									formatCoordinates(part),
									part.access && siteAccessLabel(part.access),
									...(part.hazards ?? []).map(siteHazardLabel),
								]
									.filter(Boolean)
									.join(' · ')}
							</p>
						</Row>
					)}
				</For>
			</ul>
			<div class="save-bar save-bar-sticky">
				<div class="cluster gap-2">
					<Button size="lg" class="grow" disabled={props.busy || !count()} onClick={save}>
						{props.busy
							? m.item_saving()
							: count() === 1
								? m.siteupdate_submit_one()
								: m.siteupdate_submit({ count: count() })}
					</Button>
					<BackButton to="/sites/$siteId" params={{ siteId: props.site.id }} />
				</div>
			</div>
		</section>
	)
}
