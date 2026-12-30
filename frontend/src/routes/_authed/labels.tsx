// Label sheets: QR labels for items and locations, printed on A4 Avery Zweckform L4732 (80 per sheet, with an offset for a sheet that is already partly used) or on 62 × 29 mm thermal labels.
// Each QR code is the full /q/<code> URL, so the phone's camera app opens it as well.
// What to print lives in the URL (?item=…&location=…), so item and location pages link straight here.
// A long item selection comes in the history state instead (~/lib/label-selection).
// Page size and layout: src/styles/app.css.

import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import {
	createFileRoute,
	type SearchSchemaInput,
	useLocation,
	useNavigate,
} from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { labelUrl } from 'shared/src/qr'
import type { LabelEntry } from 'shared/src/scan/types'
import { formatShortCode } from 'shared/src/short-code'
import { createMemo, For, onMount, Show } from 'solid-js'
import { ItemPicker, searchVisibleItems } from '~/components/item-types/pickers'
import { locationOptions } from '~/components/items/location-picker'
import { QrCode } from '~/components/labels/qr-code'
import { Button } from '~/components/ui/button'
import { MultiCombobox } from '~/components/ui/combobox'
import { inputClass } from '~/components/ui/input'
import { PageHeader } from '~/components/ui/page-header'
import { QueryStatus } from '~/components/ui/query-status'
import { locationsQuery } from '~/lib/items/queries'
import { labelItemsTarget } from '~/lib/label-selection'
import { rpc } from '~/lib/rpc'
import { actionErrorText } from '~/lib/run-action'
import { id, int, listOf, oneOf } from '~/lib/search-params'

const PER_SHEET = 80
const FORMATS = ['a4', 'thermal'] as const

type LabelsSearch = {
	item: string[]
	location: string[]
	format?: (typeof FORMATS)[number]
	skip?: number
}

// Links may leave out every key (SearchSchemaInput: the input type differs from the parsed one).
const parseSearch = (
	raw: Partial<Record<keyof LabelsSearch, unknown>> & SearchSchemaInput,
): LabelsSearch => ({
	item: listOf(raw.item, 400, id),
	location: listOf(raw.location, 400, id),
	format: oneOf(FORMATS, raw.format),
	skip: int(raw.skip, 0, PER_SHEET - 1),
})

const itemIdsOf = (item: string[], state: { labelItems?: unknown }) =>
	item.length ? item : listOf(state.labelItems, 400, id)

const labelsQuery = (itemIds: string[], locationIds: string[]) => ({
	queryKey: ['items', 'labels', itemIds, locationIds],
	queryFn: () => rpc.scan.labels({ itemIds, locationIds }),
})

export const Route = createFileRoute('/_authed/labels')({
	validateSearch: parseSearch,
	loaderDeps: ({ search }) => ({ item: search.item, location: search.location }),
	loader: ({ context, deps, location }) => {
		void context.queryClient.prefetchQuery(locationsQuery())
		return context.queryClient.ensureQueryData(
			labelsQuery(itemIdsOf(deps.item, location.state), deps.location),
		)
	},
	head: () => ({ meta: [{ title: `${m.labels_title()} · ${m.app_name()}` }] }),
	component: LabelsPage,
})

function Label(props: { entry: LabelEntry; origin: string; thermal: boolean }) {
	const url = () => labelUrl(props.origin, props.entry.shortCode)
	return (
		<div
			class={props.thermal ? 'print-label label-sheet-thermal' : 'print-label'}
			data-testid="label"
		>
			<QrCode
				value={url()}
				label={m.labels_qr_alt({ code: formatShortCode(props.entry.shortCode) })}
				class="print-label-qr"
			/>
			<div class="print-label-text">
				<span class="print-label-name">{props.entry.name}</span>
				<Show when={props.thermal && props.entry.context}>
					<span class="print-label-context">{props.entry.context}</span>
				</Show>
				<span class="print-label-code">{formatShortCode(props.entry.shortCode)}</span>
			</div>
		</div>
	)
}

function LabelsPage() {
	let formatField!: HTMLDivElement
	onMount(() => {
		// SegmentedControl manages the outer label's title for truncated text.
		for (const input of formatField.querySelectorAll<HTMLInputElement>('input[type="radio"]')) {
			const hint =
				input.value === 'a4' ? m.labels_format_a4_hint() : m.labels_format_thermal_hint()
			input.setAttribute('aria-description', hint)
			input.title = hint
		}
	})

	const search = Route.useSearch()
	const navigate = useNavigate({ from: '/labels' })
	const location = useLocation()
	const itemIds = createMemo(() => itemIdsOf(search().item, location().state))
	const q = useQuery(() => labelsQuery(itemIds(), search().location))
	const format = () => search().format ?? 'a4'
	const skip = () => (format() === 'a4' ? (search().skip ?? 0) : 0)
	const locations = useQuery(() => locationsQuery())
	const names = createMemo(() => new Map((q.data?.labels ?? []).map((l) => [l.id, l.name])))

	// `state: true` keeps a long item list that is not in the URL.
	const patch = (p: Partial<LabelsSearch>) =>
		navigate({ search: (s) => ({ ...s, ...p }), state: true, replace: true })
	const setItems = (ids: string[]) => {
		const { item, state } = labelItemsTarget(ids)
		return navigate({ search: (s) => ({ ...s, item }), state, replace: true })
	}

	// A4: blanks for the used labels, then the labels; 80 per sheet.
	const sheets = createMemo(() => {
		const list: (LabelEntry | null)[] = [
			...Array.from({ length: skip() }, () => null),
			...(q.data?.labels ?? []),
		]
		const out: (LabelEntry | null)[][] = []
		for (let i = 0; i < list.length; i += PER_SHEET) out.push(list.slice(i, i + PER_SHEET))
		return out
	})

	return (
		<div class="stack gap-4">
			<div class="stack gap-4 no-print">
				<PageHeader title={m.labels_title()} description={m.labels_intro()} />
				<div class="label-settings" ref={formatField}>
					<span id="label-format" class="label-text">
						{m.labels_format()}
					</span>
					<SegmentedControl
						name="label-format"
						labelledBy="label-format"
						class="label-format"
						options={[
							{ value: 'a4', label: m.labels_format_a4() },
							{ value: 'thermal', label: m.labels_format_thermal() },
						]}
						value={format()}
						onChange={(f) => void patch({ format: f })}
					/>

					<Show when={format() === 'a4'}>
						<label for="label-skip" class="label-text">
							{m.labels_skip()}
						</label>

						<input
							id="label-skip"
							type="number"
							min="0"
							max={PER_SHEET - 1}
							class={inputClass}
							value={skip()}
							onChange={(e) => {
								const n = Number(e.currentTarget.value)
								patch({
									skip:
										Number.isInteger(n) && n > 0 && n < PER_SHEET
											? n
											: undefined,
								})
							}}
							aria-describedby="label-skip-hint"
						/>
						<p id="label-skip-hint" class="hint">
							{m.labels_skip_hint()}
						</p>
					</Show>
				</div>
				<div class="stack gap-3 inline-fields divided-top">
					<div class="stack">
						<label for="label-items" class="label-text">
							{m.labels_items()}
						</label>
						<ItemPicker
							id="label-items"
							placeholder={m.common_search_placeholder()}
							label={m.labels_items()}
							multiple
							value={itemIds()}
							onChange={(v) =>
								void setItems(
									Array.isArray(v) ? v : typeof v === 'string' ? [v] : [],
								)
							}
							search={searchVisibleItems}
							itemName={(id) => names().get(id)}
						/>
					</div>
					<div class="stack">
						<label for="label-location" class="label-text">
							{m.labels_add_location()}
						</label>
						<MultiCombobox
							id="label-location"
							values={search().location}
							options={locationOptions(locations.data ?? [])}
							placeholder={m.labels_pick_location()}
							onChange={(location) => void patch({ location })}
						/>
					</div>
				</div>
				<div class="cluster gap-3">
					<Button
						size="lg"
						disabled={!(q.data?.labels.length ?? 0)}
						onClick={() => window.print()}
					>
						{m.labels_print({ count: q.data?.labels.length ?? 0 })}
					</Button>
					<p class="hint">{m.labels_print_hint()}</p>
				</div>
				<QueryStatus
					pending={q.isPending}
					error={q.isError ? actionErrorText(q.error) : undefined}
					empty={!q.data?.labels.length ? m.labels_empty() : undefined}
				/>
			</div>

			<Show when={q.data?.labels.length}>
				<section class="label-preview" aria-label={m.labels_preview()}>
					<Show
						when={format() === 'a4'}
						fallback={
							<div class="label-pages gap-3">
								<For each={q.data?.labels}>
									{(l) => (
										<Label entry={l} origin={q.data?.origin ?? ''} thermal />
									)}
								</For>
							</div>
						}
					>
						<div class="label-pages gap-4">
							<For each={sheets()}>
								{(sheet) => (
									<div class="label-sheet-a4 paper">
										<For each={sheet}>
											{(l) =>
												l ? (
													<Label
														entry={l}
														origin={q.data?.origin ?? ''}
														thermal={false}
													/>
												) : (
													<div aria-hidden="true" />
												)
											}
										</For>
									</div>
								)}
							</For>
						</div>
					</Show>
				</section>
			</Show>
		</div>
	)
}
