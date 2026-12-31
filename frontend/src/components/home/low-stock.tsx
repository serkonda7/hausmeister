// Start page: items below their minimum, each with a button to restock it.
import { useInfiniteQuery } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { formatNumber } from 'shared/src/format'
import type { ItemListRow } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, For, Show } from 'solid-js'
import { Thumb } from '~/components/items/item-card'
import { StockDialog, stockQuantity } from '~/components/items/stock-control'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { LOW_STOCK } from '~/lib/items/low-stock'
import { itemListQuery } from '~/lib/items/queries'
import { actionErrorText } from '~/lib/run-action'

function StockRow(props: { row: ItemListRow }) {
	const r = () => props.row
	const restock = () => m.home_stock_restock({ name: r().name })
	return (
		<li class="row stock-row">
			<Link
				to="/items/$itemId"
				params={{ itemId: r().id }}
				class="item-row focus-ring grow"
				data-testid="item-row"
			>
				<Thumb row={r()} class="item-row-thumb" />
				<span class="stack gap-half grow">
					<span class="item-row-name medium">{r().name}</span>
					<Show when={r().locationName}>
						{(name) => <span class="truncate fine-print">{name()}</span>}
					</Show>
				</span>
				<span class="stock-row-quantity">
					<span class="stock-row-left label-text">
						{m.home_stock_left({ quantity: stockQuantity(r().quantity, r().unit) })}
					</span>
					<Show when={r().minQuantity !== null}>
						<span class="fine-print">
							{m.item_min_quantity_short({
								n: formatNumber(r().minQuantity ?? 0, 3),
							})}
						</span>
					</Show>
				</span>
			</Link>
			<Show when={r().level !== 'view'}>
				<StockDialog
					item={r()}
					initialReason="restocked"
					trigger={(open) => (
						<Button
							variant="outline"
							size="icon"
							class="no-shrink"
							aria-label={restock()}
							title={restock()}
							onClick={open}
						>
							<Icon name="plus" size={18} />
						</Button>
					)}
				/>
			</Show>
		</li>
	)
}

export function LowStock() {
	const q = useInfiniteQuery(() => itemListQuery(LOW_STOCK))
	const page = () => q.data?.pages[0]
	const rows = createMemo(() => new Map(page()?.items.map((row) => [row.id, row])))
	// Rows are kept by id, so a refetch doesn't close a dialog in use.
	const ids = createMemo(() => Array.from(rows().keys()))
	return (
		<Show when={q.isError || ids().length > 0}>
			<section class="page-section" aria-labelledby="home-low" data-testid="low-stock">
				<div class="cluster align-baseline">
					<h2 id="home-low" class="push-left section-title">
						{m.home_low_stock()}
						<Show when={page()}>{(p) => ` (${p().total})`}</Show>
					</h2>
					<Link to="/items" search={{ low: true }} class="link small">
						{m.home_show_all()}
					</Link>
				</div>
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
				<Show when={ids().length > 0}>
					<ul class="divided" aria-labelledby="home-low">
						<For each={ids()}>
							{(id) => {
								const row = createMemo<ItemListRow | undefined>(
									(last) => rows().get(id) ?? last,
								)
								return <Show when={row()}>{(r) => <StockRow row={r()} />}</Show>
							}}
						</For>
					</ul>
				</Show>
			</section>
		</Show>
	)
}
