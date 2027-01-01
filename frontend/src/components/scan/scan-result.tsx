// What a scan found, with quick actions: an item with check out / return / ±stock, a location to open or fill, or the items carrying an ISBN (with "add" when there are none).
import { useQuery } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { CodeLookup } from 'shared/src/scan/types'
import { For, type JSX, Show } from 'solid-js'
import { TypeIcon } from '~/components/item-types/type-icon'
import { ItemBreadcrumbs } from '~/components/items/breadcrumbs'
import { ItemRowView } from '~/components/items/item-card'
import { StockControl } from '~/components/items/stock-control'
import { useItemWrite } from '~/components/items/use-item-write'
import { Button, buttonVariants } from '~/components/ui/button'
import { Pill } from '~/components/ui/pill'
import { statusLabel } from '~/lib/items/labels'
import { itemQuery, locationQuery } from '~/lib/items/queries'
import { loanSummary } from '~/lib/loans/labels'
import { itemLoansQuery } from '~/lib/loans/queries'
import { rpc } from '~/lib/rpc'
import { steadyData } from '~/lib/steady-data'

function Frame(props: { title: JSX.Element; children: JSX.Element }) {
	return (
		<section class="panel panel-highlight" aria-live="polite" data-testid="scan-result">
			<h2 class="break section-title">{props.title}</h2>
			{props.children}
		</section>
	)
}

function ItemResult(props: { id: string }) {
	const d = useQuery(() => itemQuery(props.id))
	const detail = steadyData(d)
	const l = useQuery(() => itemLoansQuery(props.id))
	const loans = steadyData(l)
	const { write } = useItemWrite({ inbox: true })
	return (
		<Show when={detail()}>
			{(detail) => {
				const it = () => detail().item
				const stock = () => detail().type.tracking === 'stock'
				return (
					<Frame
						title={
							<Link
								to="/items/$itemId"
								params={{ itemId: it().id }}
								class="hover-link"
							>
								<TypeIcon name={detail().type.icon} class="icon-inline" />
								{it().name}
							</Link>
						}
					>
						<div class="cluster small">
							<Pill variant={it().status === 'available' ? 'neutral' : 'accent'}>
								{statusLabel(it().status)}
							</Pill>
							<span class="muted">{detail().owner.name}</span>
						</div>
						<Show when={detail().path.length}>
							<div class="small">
								<ItemBreadcrumbs path={detail().path} />
							</div>
						</Show>
						<Show when={stock() || it().minQuantity != null}>
							<StockControl
								item={it()}
								portions={detail().portions}
								canUse={detail().permissions.canUse}
								compact
							/>
						</Show>
						<Show when={loans()}>
							{(loans) => (
								<div class="stack">
									<For each={loans().open.filter((x) => x.status === 'out')}>
										{(loan) => (
											<div class="cluster">
												<span class="small">
													{m.scan_lent_to({
														summary: loanSummary(loan, {
															stock: stock(),
														}),
													})}
												</span>
												<Show when={loan.actions.return}>
													<Button
														onClick={() =>
															void write(
																() =>
																	rpc.loans.return({
																		loanId: loan.id,
																	}),
																{
																	success: m.loans_returned_toast(
																		{
																			name: it().name,
																		},
																	),
																},
															)
														}
													>
														{m.loans_action_return()}
													</Button>
												</Show>
											</div>
										)}
									</For>
									<div class="cluster">
										<Show when={loans().canCheckout && loans().available >= 1}>
											<Button
												onClick={() =>
													void write(
														() =>
															rpc.loans.checkout({ itemId: it().id }),
														{
															success: m.loans_lent_toast({
																name: it().name,
															}),
														},
													)
												}
											>
												{m.scan_checkout_me()}
											</Button>
										</Show>
										<Link
											to="/items/$itemId"
											params={{ itemId: it().id }}
											class={buttonVariants({ variant: 'outline' })}
										>
											{loans().canCheckout || !loans().canRequest
												? m.scan_open_item()
												: m.scan_open_to_request()}
										</Link>
									</div>
								</div>
							)}
						</Show>
					</Frame>
				)
			}}
		</Show>
	)
}

function LocationResult(props: { id: string; canAdd: boolean }) {
	const q = useQuery(() => locationQuery(props.id))
	const place = steadyData(q)
	return (
		<Show when={place()}>
			{(l) => (
				<Frame title={l().name}>
					<Show when={l().path.length}>
						<p class="hint">
							{l()
								.path.map((p) => p.name)
								.join(' › ')}
						</p>
					</Show>
					<p class="small">{m.scan_location_count({ count: l().totalCount })}</p>
					<div class="cluster">
						<Link
							to="/locations/$locationId"
							params={{ locationId: l().id }}
							class={buttonVariants({ variant: 'default' })}
						>
							{m.scan_open_location()}
						</Link>
						<Show when={props.canAdd}>
							<Link
								to="/items/place"
								search={{ loc: l().id }}
								class={buttonVariants({ variant: 'outline' })}
							>
								{m.place_scan_here()}
							</Link>
							<Link
								to="/items/new"
								search={{ loc: l().id }}
								class={buttonVariants({ variant: 'outline' })}
							>
								{m.scan_add_here()}
							</Link>
						</Show>
					</div>
				</Frame>
			)}
		</Show>
	)
}

export function ScanResult(props: { result: CodeLookup; canAdd: boolean }) {
	const r = () => props.result
	return (
		<>
			<Show when={r().kind === 'item' && r()}>
				{(x) => <ItemResult id={(x() as { id: string }).id} />}
			</Show>
			<Show when={r().kind === 'location' && r()}>
				{(x) => <LocationResult id={(x() as { id: string }).id} canAdd={props.canAdd} />}
			</Show>
			<Show
				when={
					r().kind === 'matches'
						? (r() as Extract<CodeLookup, { kind: 'matches' }>)
						: null
				}
			>
				{(x) => (
					<Frame
						title={
							x().items.length
								? m.scan_matches({ count: x().items.length, code: x().code })
								: m.scan_no_match({ code: x().code })
						}
					>
						<Show when={x().items.length}>
							<ul class="divided" aria-label={m.scan_matches_label()}>
								<For each={x().items}>
									{(row) => (
										<li>
											<ItemRowView row={row} />
										</li>
									)}
								</For>
							</ul>
						</Show>
						<Show when={props.canAdd}>
							<div>
								<Link
									to="/items/new"
									search={{ isbn: x().isbn }}
									class={buttonVariants({
										variant: x().items.length ? 'outline' : 'default',
									})}
								>
									{m.scan_add_book()}
								</Link>
							</div>
						</Show>
					</Frame>
				)}
			</Show>
		</>
	)
}
