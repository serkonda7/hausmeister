import { SegmentedControl } from '@serkonda7/solid-components'
import { Link } from '@tanstack/solid-router'
// The entries found in an import: tick what to take, see errors and likely duplicates.
import { m } from 'shared/src/paraglide/messages'
import type { ImportSiteEntry } from 'shared/src/sites/inputs'
import { For, Show } from 'solid-js'
import { Checkbox } from '~/components/ui/checkbox'
import { Icon } from '~/components/ui/icons'
import { Pill } from '~/components/ui/pill'
import { SITE_CATEGORY_ICONS, siteCategoryLabel, siteConditionLabel } from '~/lib/sites/labels'
import type { ImportRow, SiteMatch } from './import-parse'
import { distanceText } from './map-text'
import { formatCoordinates } from './position-parse'

const meta = (e: ImportSiteEntry, meters?: number) =>
	[
		siteCategoryLabel(e.category),
		meters !== undefined && distanceText(meters),
		e.condition && siteConditionLabel(e.condition),
		e.built,
		formatCoordinates(e),
	]
		.filter(Boolean)
		.join(' · ')

export const importRowId = (id: string) => `siteimport-row-${id}`

export function ImportList(props: {
	rows: ImportRow[]
	/** Row id -> why it may be a duplicate. */
	duplicates: ReadonlyMap<string, string>
	/** Row id -> the site here it stands for; given when rows can also update sites. */
	matches?: ReadonlyMap<string, SiteMatch>
	/** Rows with a match that become a new entry all the same. */
	asNew: ReadonlySet<string>
	onAsNew: (id: string, asNew: boolean) => void
	skipped: ReadonlySet<string>
	/** The row whose pin is highlighted. */
	focused?: string
	disabled?: boolean
	onToggle: (id: string, take: boolean) => void
	onFocus: (id: string) => void
}) {
	return (
		<ul class="siteimport-list divided" aria-label={m.siteimport_entries()}>
			<For each={props.rows}>
				{(row) => (
					<li
						class="siteimport-row"
						id={importRowId(row.id)}
						data-focused={props.focused === row.id ? '' : undefined}
					>
						<Checkbox
							label={
								<span class="sr-only">
									{props.matches?.has(row.id) && !props.asNew.has(row.id)
										? m.siteimport_select_update({ name: row.name })
										: m.siteimport_select({ name: row.name })}
								</span>
							}
							checked={!!row.entry && !props.skipped.has(row.id)}
							disabled={
								props.disabled || !row.entry || props.matches?.get(row.id)?.linked
							}
							onChange={(take) => props.onToggle(row.id, take)}
						/>
						<div class="stack gap-1">
							<Show
								when={row.entry}
								fallback={
									<>
										<p class="medium break">{row.name}</p>
										<For each={row.errors}>
											{(e) => <p class="error-text break">{e}</p>}
										</For>
									</>
								}
							>
								{(entry) => (
									<>
										<button
											type="button"
											class="siteimport-name focus-ring"
											aria-pressed={props.focused === row.id}
											onClick={() => props.onFocus(row.id)}
										>
											<Icon
												name={SITE_CATEGORY_ICONS[entry().category]}
												size={18}
											/>
											<span class="medium break">{row.name}</span>
										</button>
										<p class="fine-print break">{meta(entry(), row.meters)}</p>
										<Show when={entry().summary}>
											<p class="small break">{entry().summary}</p>
										</Show>
										<Show when={props.duplicates.get(row.id)}>
											{(reason) => (
												<div class="cluster">
													<Pill tone="warning">
														{m.siteimport_duplicate()}
													</Pill>
													<span class="small break">{reason()}</span>
												</div>
											)}
										</Show>
										<Show when={props.matches}>
											{(matches) => (
												<Match
													match={matches().get(row.id)}
													taken={!props.skipped.has(row.id)}
													asNew={props.asNew.has(row.id)}
													disabled={props.disabled}
													onAsNew={(asNew) =>
														props.onAsNew(row.id, asNew)
													}
												/>
											)}
										</Show>
										<Show
											when={row.link}
											fallback={<Details entry={entry()} />}
										>
											{(url) => <PlaceLink url={url()} />}
										</Show>
									</>
								)}
							</Show>
						</div>
					</li>
				)}
			</For>
		</ul>
	)
}

/** Whether the row is new here, known, or about to update a site, and which one. */
function Match(props: {
	match: SiteMatch | undefined
	taken: boolean
	asNew: boolean
	disabled?: boolean
	onAsNew: (asNew: boolean) => void
}) {
	return (
		<Show when={props.match} fallback={<NewPill />}>
			{(match) => (
				<>
					<div class="cluster">
						<Show when={!props.asNew || match().linked} fallback={<NewPill />}>
							<Show
								when={props.taken}
								fallback={<Pill>{m.siteimport_existing()}</Pill>}
							>
								<Pill tone="warning">{m.siteimport_updated()}</Pill>
							</Show>
						</Show>
						<Link
							to="/sites/$siteId"
							params={{ siteId: match().id }}
							class="link small break touch-line"
						>
							{match().name}
						</Link>
						<span class="small">
							{match().linked
								? m.siteimport_match_linked()
								: m.siteimport_match_distance({
										distance: distanceText(match().meters ?? 0),
									})}
						</span>
					</div>
					<Show when={props.taken}>
						<SegmentedControl
							ariaLabel={m.siteimport_match_action()}
							class="self-start"
							disabled={props.disabled}
							options={[
								{ value: 'update', label: m.siteimport_match_update() },
								{ value: 'new', label: m.siteimport_match_new() },
							]}
							value={props.asNew ? 'new' : 'update'}
							onChange={(v) => props.onAsNew(v === 'new')}
						/>
					</Show>
				</>
			)}
		</Show>
	)
}

const NewPill = () => (
	<div class="cluster">
		<Pill variant="neutral">{m.siteimport_new()}</Pill>
	</div>
)

/** To a place's page on lostplace.club. */
export function PlaceLink(props: { url: string }) {
	return (
		<a class="link small touch-line" href={props.url} target="_blank" rel="noopener noreferrer">
			{m.sitenearby_open()} <Icon name="external-link" size={14} class="icon-inline" />
		</a>
	)
}

function Details(props: { entry: ImportSiteEntry }) {
	return (
		<Show
			when={
				props.entry.parts?.length ||
				props.entry.facts?.length ||
				props.entry.article ||
				props.entry.timeline?.length ||
				props.entry.sources?.length
			}
		>
			<details>
				<summary class="siteimport-summary small link">{m.siteimport_details()}</summary>
				<div class="stack gap-2 small">
					<Show when={props.entry.parts?.length}>
						<ol class="stack gap-1">
							<For each={props.entry.parts}>
								{(part, i) => (
									<li class="break">
										{i() + 1}. {part.name}
										<Show when={part.note}> ({part.note})</Show>
										<span class="hint"> · {formatCoordinates(part)}</span>
									</li>
								)}
							</For>
						</ol>
					</Show>
					<Show when={props.entry.facts?.length}>
						<dl class="facts facts-free">
							<For each={props.entry.facts}>
								{(row) => (
									<>
										<dt class="hint">{row.label}</dt>
										<dd class="break">{row.value}</dd>
									</>
								)}
							</For>
						</dl>
					</Show>
					<Show when={props.entry.article}>
						<p class="pre-line">{props.entry.article}</p>
					</Show>
					<Show when={props.entry.timeline?.length}>
						<dl class="facts facts-free">
							<For each={props.entry.timeline}>
								{(event) => (
									<>
										<dt class="hint">{event.date}</dt>
										<dd class="break">{event.text}</dd>
									</>
								)}
							</For>
						</dl>
					</Show>
					<ol class="stack gap-1">
						<For each={props.entry.sources}>
							{(source, i) => (
								<li class="break">
									{i() + 1}. {source.text}{' '}
									<Show when={source.url}>
										{(url) => (
											<a
												href={url()}
												class="link break-all"
												target="_blank"
												rel="noopener noreferrer"
											>
												{url()}
											</a>
										)}
									</Show>
								</li>
							)}
						</For>
					</ol>
				</div>
			</details>
		</Show>
	)
}
