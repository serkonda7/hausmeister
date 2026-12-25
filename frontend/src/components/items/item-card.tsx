// Item list building blocks shared by the items list, the home page and the
// location and container pages: a grid card, a list row, and <ItemResults>,
// which pages through rpc.search.items with the keyset cursor.
//
//   <ItemResults input={toSearchInput(search)} view="grid" />
import { useInfiniteQuery } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { fileUrl } from 'shared/src/attachments/rules'
import { formatCents, formatNumber } from 'shared/src/format'
import type { SearchItemsInput } from 'shared/src/items/inputs'
import type { ItemListRow, ItemPage } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createEffect, createMemo, For, type JSX, onCleanup, Show } from 'solid-js'
import { TypeIcon } from '~/components/item-types/type-icon'
import { Button } from '~/components/ui/button'
import { Pill } from '~/components/ui/pill'
import { cn } from '~/lib/cn'
import { statusLabel } from '~/lib/items/labels'
import type { ItemView } from '~/lib/items/list-search'
import { itemListQuery } from '~/lib/items/queries'
import { actionErrorText } from '~/lib/run-action'

const itemCountText = (n: number) =>
	n === 1 ? m.items_count_one() : m.items_count({ count: formatNumber(n) })

function Thumb(props: { row: ItemListRow; class?: string }) {
	return (
		<Show
			when={props.row.photoId}
			fallback={
				<span class={cn('item-thumb item-thumb-glyph', props.class)} aria-hidden="true">
					<TypeIcon name={props.row.typeIcon} size={32} />
				</span>
			}
		>
			{(id) => (
				<img
					src={fileUrl(id(), 'thumb')}
					alt=""
					loading="lazy"
					decoding="async"
					class={cn('item-thumb', props.class)}
				/>
			)}
		</Show>
	)
}

const price = (r: ItemListRow) =>
	'priceCents' in r && r.priceCents != null ? formatCents(r.priceCents) : null

function StatusPills(props: { row: ItemListRow; hideLowStock?: boolean }) {
	return (
		<>
			<Show when={props.row.status !== 'available'}>
				<Pill variant="neutral">{statusLabel(props.row.status)}</Pill>
			</Show>
			<Show when={props.row.lowStock && !props.hideLowStock}>
				<Pill tone="warning">{m.items_low_stock_badge()}</Pill>
			</Show>
		</>
	)
}

const meta = (r: ItemListRow) => [r.locationName, r.owner.name].filter(Boolean).join(' · ')

function ItemCard(props: { row: ItemListRow }) {
	const r = () => props.row
	return (
		<Link
			to="/items/$itemId"
			params={{ itemId: r().id }}
			class="item-card focus-ring"
			data-testid="item-card"
		>
			<Thumb row={r()} class="item-card-thumb" />
			<div class="item-card-body">
				<span class="item-card-name">{r().name}</span>
				<span class="truncate fine-print">{meta(r())}</span>
				<div class="cluster gap-1">
					<StatusPills row={r()} />
					<Show when={price(r())}>
						{(p) => <span class="push-right fine-print medium">{p()}</span>}
					</Show>
				</div>
			</div>
		</Link>
	)
}

export function ItemRowView(props: { row: ItemListRow; hideLowStock?: boolean }) {
	const r = () => props.row
	return (
		<Link
			to="/items/$itemId"
			params={{ itemId: r().id }}
			class="item-row focus-ring"
			data-testid="item-row"
		>
			<Thumb row={r()} class="item-row-thumb" />
			<div class="stack gap-half grow">
				<span class="item-row-name medium">{r().name}</span>
				<span class="truncate fine-print">
					{[r().typeName, meta(r())].filter(Boolean).join(' · ')}
				</span>
				<div class="cluster gap-1 hide-empty">
					<StatusPills row={r()} hideLowStock={props.hideLowStock} />
					<Show when={r().quantity !== 1 || r().unit}>
						<span class="fine-print">
							{formatNumber(r().quantity)} {r().unit ?? ''}
						</span>
					</Show>
				</div>
			</div>
			<Show when={price(r())}>{(p) => <span class="no-shrink label-text">{p()}</span>}</Show>
		</Link>
	)
}

/** Keep a separate keyed list for each page so appending a page doesn't
 * flatten and reconcile all previously loaded rows. */
function ItemGrid(props: {
	pages: ItemPage[]
	view: ItemView
	label: string
	hideLowStock?: boolean
}) {
	const list = () => props.view === 'list'
	return (
		<ul
			class={list() ? 'divided' : 'item-grid'}
			aria-label={props.label}
			data-testid="item-results"
		>
			<For each={props.pages}>
				{(page) => (
					<For each={page.items}>
						{(row) => (
							<li>
								{list() ? (
									<ItemRowView row={row} hideLowStock={props.hideLowStock} />
								) : (
									<ItemCard row={row} />
								)}
							</li>
						)}
					</For>
				)}
			</For>
		</ul>
	)
}

/**
 * The paged result list for one rpc.search.items input. Loads the next page when
 * the end of the list scrolls into view, with a "load more" button as the
 * keyboard and fallback path. `empty` is shown when nothing matches.
 */
export function ItemResults(props: {
	input: Omit<SearchItemsInput, 'cursor'>
	view?: ItemView
	hideLowStock?: boolean
	label: string
	empty: JSX.Element
	/** Show the result count above the list (announced politely). */
	showCount?: boolean
	/** Ends the count line. */
	countExtra?: JSX.Element
	/** Follows the list or the empty state. */
	after?: JSX.Element
	/** Stop after the first page (home page teasers). */
	firstPageOnly?: boolean
	/** Called with the total match count whenever it is known. */
	onTotal?: (n: number) => void
}) {
	const q = useInfiniteQuery(() => itemListQuery(props.input))
	const hasRows = createMemo(() => q.data?.pages.some((p) => p.items.length > 0) ?? false)
	const first = () => q.data?.pages[0]
	const canLoadMore = () => !props.firstPageOnly && q.hasNextPage
	createEffect(() => {
		const t = first()?.total
		if (t !== undefined) props.onTotal?.(t)
	})

	let sentinel: HTMLDivElement | undefined
	createEffect(() => {
		if (!canLoadMore() || !sentinel || typeof IntersectionObserver === 'undefined') return
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting) && q.hasNextPage && !q.isFetchingNextPage)
					void q.fetchNextPage()
			},
			{ rootMargin: '600px 0px' },
		)
		io.observe(sentinel)
		onCleanup(() => io.disconnect())
	})

	return (
		<div class="stack gap-3">
			<Show when={props.showCount}>
				<div class="hint result-count divided-top" role="status" aria-live="polite">
					<Show when={first()}>
						{(p) => (
							<>
								{itemCountText(p().total)}
								<Show when={p().mode === 'prefix'}> · {m.items_prefix_hint()}</Show>
								{props.countExtra}
							</>
						)}
					</Show>
				</div>
			</Show>
			<Show when={q.isError}>
				<p role="alert" class="note note-danger">
					{actionErrorText(q.error)}{' '}
					<Button
						variant="link"
						class="inline-link-button"
						onClick={() => void q.refetch()}
					>
						{m.items_retry()}
					</Button>
				</p>
			</Show>
			<Show when={q.isPending && !q.data}>
				<p class="hint">{m.common_loading()}</p>
			</Show>
			<Show when={q.isSuccess && !hasRows()}>{props.empty}</Show>
			<Show when={hasRows()}>
				<ItemGrid
					pages={q.data?.pages ?? []}
					view={props.view ?? 'grid'}
					hideLowStock={props.hideLowStock}
					label={props.label}
				/>
			</Show>
			<Show when={canLoadMore()}>
				<div ref={sentinel} class="load-more">
					<Button
						variant="outline"
						disabled={q.isFetchingNextPage}
						onClick={() => void q.fetchNextPage()}
					>
						{q.isFetchingNextPage ? m.common_loading() : m.items_load_more()}
					</Button>
				</div>
			</Show>
			{props.after}
		</div>
	)
}
