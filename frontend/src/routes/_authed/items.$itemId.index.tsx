// Item detail: photos, fields, place, owner, visibility, tags, contents,
// relations, files, history, sharing, and the actions the caller's level allows.

import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound } from '@tanstack/solid-router'
import { formatCents, formatIsoDay, formatNumber } from 'shared/src/format'
import type { SearchItemsInput } from 'shared/src/items/inputs'
import type { ItemDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { formatShortCode } from 'shared/src/short-code'
import { createMemo, createSignal, For, type JSX, Show } from 'solid-js'
import { AttachmentFileList } from '~/components/attachments/file-list'
import { PhotoGallery } from '~/components/attachments/gallery'
import { attachmentsQuery } from '~/components/attachments/queries'
import { AttachmentUploader } from '~/components/attachments/uploader'
import { AttributeList } from '~/components/item-types/attribute-list'
import { TypeIcon } from '~/components/item-types/type-icon'
import { ItemBreadcrumbs } from '~/components/items/breadcrumbs'
import { ItemActionMenu, MoveAction } from '~/components/items/item-actions'
import { ItemResults } from '~/components/items/item-card'
import { ItemHistory } from '~/components/items/item-history'
import { ItemRelationsSection } from '~/components/items/item-relations'
import { Maintenance } from '~/components/items/maintenance'
import { isMissing, NotFoundCard } from '~/components/items/not-found'
import { SplitDialog } from '~/components/items/split-dialog'
import { StockControl } from '~/components/items/stock-control'
import { ItemLoansSection } from '~/components/loans/item-loans'
import { ItemSites } from '~/components/sites/item-sites'
import { TransferBanner } from '~/components/transfers/transfer'
import { buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Pill } from '~/components/ui/pill'
import { itemTypesQuery } from '~/lib/item-types/queries'
import { statusLabel } from '~/lib/items/labels'
import {
	itemHistoryPagesQuery,
	itemListQuery,
	itemQuery,
	principalsQuery,
} from '~/lib/items/queries'
import { itemLoansQuery } from '~/lib/loans/queries'
import { maintenanceQuery } from '~/lib/maintenance/queries'
import { itemRelationsQuery } from '~/lib/relations/queries'
import { itemSitesQuery } from '~/lib/sites/queries'
import { steadyData } from '~/lib/steady-data'
import { itemTransferQuery } from '~/lib/transfers/queries'

const contentsInput = (containerId: string): SearchItemsInput => ({
	containerId,
	sort: 'name_asc',
})

export const Route = createFileRoute('/_authed/items/$itemId/')({
	loader: async ({ context, params }) => {
		if (params.itemId.length > 64) throw notFound()
		const qc = context.queryClient
		const id = params.itemId
		// All at once rather than item first: they only need the id. When the item
		// is missing they fail too, and the item's own error decides below.
		const sections = Promise.all([
			qc.ensureQueryData(attachmentsQuery(id)),
			qc.ensureQueryData(itemLoansQuery(id)),
			qc.ensureQueryData(itemTransferQuery(id)),
			qc.ensureQueryData(itemRelationsQuery(id)),
		])
		sections.catch(() => {})
		// Read while the page renders (history, type change, owner/share pickers);
		// fetched now, the page doesn't wait for them after its first render.
		void qc.prefetchInfiniteQuery(itemHistoryPagesQuery(id))
		void qc.prefetchQuery(itemTypesQuery())
		void qc.prefetchQuery(itemTypesQuery(false))
		void qc.prefetchQuery(itemSitesQuery(id))
		if (can(context.user, 'people')) void qc.prefetchQuery(principalsQuery())
		try {
			const d = await qc.ensureQueryData(itemQuery(id))
			if (d.permissions.canEdit) void qc.prefetchQuery(maintenanceQuery(id))
			if (d.contentsCount > 0) void qc.prefetchInfiniteQuery(itemListQuery(contentsInput(id)))
			await sections
			return { name: d.item.name }
		} catch (err) {
			if (isMissing(err, ['ITEM_NOT_FOUND'])) throw notFound()
			throw err
		}
	},
	head: ({ loaderData }) => ({
		meta: [{ title: `${loaderData?.name ?? m.item_not_found_title()} · ${m.app_name()}` }],
	}),
	notFoundComponent: () => <NotFoundCard kind="item" />,
	component: ItemPage,
})

function Fact(props: { label: string; children: JSX.Element; testId?: string }) {
	return (
		<>
			<dt class="hint">{props.label}</dt>
			<dd class="break" data-testid={props.testId}>
				{props.children}
			</dd>
		</>
	)
}

function Section(props: {
	title: string
	id: string
	children: JSX.Element
	icon?: 'list' | 'receipt'
	actions?: JSX.Element
}) {
	return (
		<section class="page-section" aria-labelledby={props.id}>
			<div class="cluster">
				<h2 id={props.id} class="push-left section-title">
					<Show when={props.icon}>
						{(icon) => <Icon name={icon()} class="icon-inline" size={18} />}
					</Show>
					{props.title}
				</h2>
				{props.actions}
			</div>
			{props.children}
		</section>
	)
}

function ItemPage() {
	const params = Route.useParams()
	const q = useQuery(() => itemQuery(params().itemId))
	const detail = steadyData(q)
	return (
		<Show
			when={detail()}
			fallback={
				<Show when={q.isError}>
					<NotFoundCard kind="item" />
				</Show>
			}
		>
			{(d) => (
				<Show when={d().item.id} keyed>
					{(_id) => <ItemView detail={d()} />}
				</Show>
			)}
		</Show>
	)
}

function ItemView(props: { detail: ItemDetail }) {
	const ctx = Route.useRouteContext()
	const d = () => props.detail
	const it = () => d().item
	const perms = () => d().permissions
	const price = () =>
		'priceCents' in it() && it().priceCents != null
			? formatCents(it().priceCents as number)
			: null

	const attachments = useQuery(() => attachmentsQuery(it().id))
	const attachmentData = steadyData(attachments)
	const relations = useQuery(() => itemRelationsQuery(it().id))
	const relationData = steadyData(relations)
	const files = () => attachmentData()?.attachments ?? []
	const documents = createMemo(() => files().filter((a) => a.kind !== 'photo'))
	const receipt = () => documents().find((a) => a.kind === 'receipt')
	const hasPhoto = () => files().some((a) => a.kind === 'photo')
	const isStock = () => d().type.tracking === 'stock'
	const showQuantity = () =>
		!isStock() && it().minQuantity == null && (it().quantity !== 1 || it().unit)
	const hasAttributes = () =>
		Object.keys(it().attributes).length ||
		Object.keys(d().hiddenReferences).length ||
		(perms().canEdit && d().type.effectiveFields.some((f) => f.kind === 'rating' && !f.hidden))
	const [tab, setTab] = createSignal('overview')
	const tabs = createMemo(() =>
		[
			{ key: 'overview', label: m.item_overview(), count: 0 },
			{ key: 'files', label: m.item_documents(), count: files().length },
			{
				key: 'relations',
				label: m.relations_title(),
				count: relationData()?.relations.length ?? 0,
			},
			{ key: 'history', label: m.item_history(), count: 0 },
		].filter(
			(t) =>
				t.count ||
				t.key === 'overview' ||
				t.key === 'history' ||
				(t.key === 'files' ? perms().canEdit : relationData()?.canAdd),
		),
	)
	const current = () => (tabs().some((t) => t.key === tab()) ? tab() : 'overview')
	return (
		<article class="item-detail stack gap-2" aria-labelledby="item-title">
			<header class="item-summary stack gap-2">
				<div class="cluster small">
					<Show when={d().path.length}>
						<div class="small">
							<ItemBreadcrumbs path={d().path} />
						</div>
					</Show>
					<Show when={it().shortCode}>
						<span class="mono muted short-code" data-testid="short-code">
							<span class="sr-only">{m.item_short_code()}: </span>
							{formatShortCode(it().shortCode ?? '')}
						</span>
						<Link to="/labels" search={{ item: [it().id] }} class="link">
							<Icon name="printer" size={18} />
							<span class="sr-only">{m.labels_print_one()}</span>
						</Link>
					</Show>
				</div>
				<div class="item-hero">
					<div class="stack gap-2">
						<div class="cluster small">
							<Pill
								tone={it().status === 'available' ? 'success' : undefined}
								variant={it().status === 'available' ? 'neutral' : 'accent'}
							>
								{statusLabel(it().status)}
							</Pill>
							<span class="break">
								<TypeIcon name={d().type.icon} class="icon-inline" size={17} />
								{d().type.name}
							</span>
						</div>
						<h1 id="item-title" class="item-title break">
							{it().name}
						</h1>
						<Show when={it().description}>
							<p class="pre-line muted break">{it().description}</p>
						</Show>
						<dl class="pairs">
							<Fact label={m.item_field_location()}>
								<ItemBreadcrumbs
									path={d().path}
									label={m.item_place_of({ name: it().name })}
								/>
							</Fact>
							<Fact label={m.item_field_owner()} testId="item-owner">
								{d().owner.name}
							</Fact>
							<Fact label={m.item_field_visibility()} testId="item-visibility">
								{it().visibility === 'private'
									? m.item_visibility_private_short()
									: m.item_visibility_household_short()}
							</Fact>
						</dl>
						<div class="cluster gap-2 item-buttons">
							<Show when={perms().canEdit}>
								<Link
									to="/items/$itemId/edit"
									params={{ itemId: it().id }}
									class={buttonVariants({ variant: 'default' })}
								>
									<Icon name="pencil" size={16} />
									{m.item_action_edit()}
								</Link>
							</Show>

							<Show when={perms().canUse}>
								<MoveAction detail={d()} />
							</Show>
							<Show when={perms().canUse || can(ctx().user, 'items.write')}>
								<ItemActionMenu detail={d()} user={ctx().user} />
							</Show>
						</div>
					</div>
					<Show when={hasPhoto()}>
						<PhotoGallery itemId={it().id} level={it().level} coverOnly />
					</Show>
				</div>
			</header>
			<TransferBanner itemId={it().id} itemName={it().name} />
			<nav class="item-tabs" aria-label={m.item_details()}>
				<For each={tabs()}>
					{(t) => (
						<button
							type="button"
							class="focus-ring"
							aria-pressed={current() === t.key}
							onClick={() => setTab(t.key)}
						>
							{t.label}
							<Show when={t.count}>
								<span>{t.count}</span>
							</Show>
						</button>
					)}
				</For>
			</nav>
			<Show when={current() === 'overview'}>
				<Show when={isStock() || it().minQuantity != null}>
					<Section title={m.stock_title()} id="item-stock">
						<StockControl
							item={it()}
							portions={d().portions}
							canUse={perms().canUse}
							actions={
								<Show when={perms().canEdit && isStock()}>
									<SplitDialog
										item={it()}
										portions={d().portions}
										userId={ctx().user.id}
									/>
								</Show>
							}
						/>
					</Section>
				</Show>

				<div class="item-facts">
					<Show
						when={
							showQuantity() || it().condition || d().tags.length || hasAttributes()
						}
					>
						<Section title={m.item_details()} id="item-details" icon="list">
							<Show when={showQuantity() || it().condition || d().tags.length}>
								<dl class="pairs">
									<Show when={showQuantity()}>
										<Fact label={m.item_field_quantity()}>
											{formatNumber(it().quantity, 3)} {it().unit ?? ''}
										</Fact>
									</Show>
									<Show when={it().condition}>
										<Fact label={m.item_field_condition()}>
											{it().condition}
										</Fact>
									</Show>
									<Show when={d().tags.length}>
										<Fact label={m.item_field_tags()}>
											<ul class="cluster gap-1">
												<For each={d().tags}>
													{(t) => (
														<li>
															<Link
																to="/items"
																search={{ tag: [t.id] }}
																class="tag-chip"
															>
																<Show when={t.color}>
																	<span
																		class="swatch swatch-round swatch-sm"
																		style={{
																			'background-color':
																				t.color ??
																				undefined,
																		}}
																		aria-hidden="true"
																	/>
																</Show>
																{t.name}
															</Link>
														</li>
													)}
												</For>
											</ul>
										</Fact>
									</Show>
								</dl>
							</Show>
							<Show when={hasAttributes()}>
								<AttributeList detail={d()} userId={ctx().user.id} />
							</Show>
						</Section>
					</Show>
					<Show when={it().acquiredFrom || it().acquiredOn || price() || receipt()}>
						<Section title={m.item_acquisition()} id="item-acquisition" icon="receipt">
							<dl class="pairs">
								<Show when={it().acquiredFrom}>
									<Fact label={m.item_field_acquired_from()}>
										{it().acquiredFrom}
									</Fact>
								</Show>
								<Show when={it().acquiredOn}>
									{(a) => (
										<Fact label={m.item_field_acquired_on()}>
											{formatIsoDay(a())}
										</Fact>
									)}
								</Show>
								<Show when={price()}>
									{(p) => (
										<Fact label={m.item_field_price()} testId="item-price">
											{p()}
										</Fact>
									)}
								</Show>

								<Show when={receipt()}>
									{(a) => (
										<Fact label={m.attachments_kind_receipt()}>
											<button
												type="button"
												class="link break"
												onClick={() => setTab('files')}
											>
												{a().originalName || m.attachments_receipts()}
											</button>
										</Fact>
									)}
								</Show>
							</dl>
						</Section>
					</Show>
				</div>
				<ItemLoansSection detail={d()} user={ctx().user} />
				<ItemSites itemId={it().id} />
				<Show when={d().contentsCount > 0}>
					<Section
						title={m.item_contents({ count: d().contentsCount })}
						id="item-contents"
						actions={
							<Show when={can(ctx().user, 'items.write')}>
								<Link
									to="/items/place"
									search={{ container: it().id }}
									class={buttonVariants({ variant: 'outline', size: 'sm' })}
								>
									{m.place_scan_here()}
								</Link>
								<Link
									to="/items/new"
									search={{ container: it().id }}
									class={buttonVariants({ variant: 'outline', size: 'sm' })}
								>
									{m.item_add_inside()}
								</Link>
							</Show>
						}
					>
						<ItemResults
							input={contentsInput(it().id)}
							view="list"
							label={m.item_contents_label({ name: it().name })}
							empty={<p class="hint">{m.item_contents_empty()}</p>}
						/>
					</Section>
				</Show>
				<Show when={d().contentsCount === 0 && can(ctx().user, 'items.write')}>
					<p class="cluster small">
						<Link to="/items/new" search={{ container: it().id }} class="link">
							{m.item_add_inside()}
						</Link>
						<Link to="/items/place" search={{ container: it().id }} class="link">
							{m.place_scan_here()}
						</Link>
					</p>
				</Show>

				<Show when={perms().canEdit}>
					<Maintenance itemId={it().id} level={it().level} />
				</Show>
			</Show>
			{/* Keep upload progress and pending files when switching tabs. */}
			<div hidden={current() !== 'files'}>
				<div class="stack gap-2">
					<Show when={hasPhoto() || perms().canEdit}>
						<Section title={m.attachments_photos()} id="item-photos">
							<PhotoGallery itemId={it().id} level={it().level} />
							<AttachmentUploader
								itemId={it().id}
								level={it().level}
								kinds={['photo']}
							/>
						</Section>
					</Show>
					<Show when={perms().canEdit || documents().length}>
						<Section title={m.item_files()} id="item-files">
							<Show when={perms().canEdit}>
								<div class="stack">
									<h3 class="medium">{m.attachments_receipts()}</h3>
									<p class="fine-print">{m.attachments_receipts_hint()}</p>
									<AttachmentFileList
										itemId={it().id}
										level={it().level}
										kind="receipt"
									/>
								</div>
							</Show>
							<Show
								when={
									perms().canEdit || documents().some((a) => a.kind === 'manual')
								}
							>
								<div class="stack">
									<h3 class="medium">{m.attachments_manuals()}</h3>
									<AttachmentFileList
										itemId={it().id}
										level={it().level}
										kind="manual"
									/>
								</div>
							</Show>
							<Show when={documents().some((a) => a.kind === 'other')}>
								<div class="stack">
									<h3 class="medium">{m.attachments_others()}</h3>
									<AttachmentFileList
										itemId={it().id}
										level={it().level}
										kind="other"
									/>
								</div>
							</Show>
							<AttachmentUploader
								itemId={it().id}
								level={it().level}
								kinds={['receipt', 'manual', 'other']}
							/>
						</Section>
					</Show>
				</div>
			</div>
			<Show when={current() === 'relations'}>
				<ItemRelationsSection itemId={it().id} itemName={it().name} />
			</Show>
			<Show when={current() === 'history'}>
				<Section title={m.item_history()} id="item-history">
					<ItemHistory itemId={it().id} fields={d().type.effectiveFields} />
				</Section>
			</Show>
		</article>
	)
}
