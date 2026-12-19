// Item detail: photos, fields, place, owner, visibility, tags, contents,
// relations, files, history, sharing, and the actions the caller's level allows.
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound } from '@tanstack/solid-router'
import { formatCents, formatDate, formatNumber } from 'shared/src/format'
import type { SearchItemsInput } from 'shared/src/items/inputs'
import type { ItemDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, For, type JSX, Show } from 'solid-js'
import { AttachmentFileList } from '~/components/attachments/file-list'
import { PhotoGallery } from '~/components/attachments/gallery'
import { attachmentsQuery } from '~/components/attachments/queries'
import { AttachmentUploader } from '~/components/attachments/uploader'
import { AttributeList } from '~/components/item-types/attribute-list'
import { typeIconOf } from '~/components/item-types/type-icon'
import { ItemBreadcrumbs } from '~/components/items/breadcrumbs'
import {
	DeleteAction,
	MoveAction,
	OwnerAction,
	StatusAction,
	TypeAction,
	VisibilityAction,
} from '~/components/items/item-actions'
import { ItemResults } from '~/components/items/item-card'
import { ItemHistory } from '~/components/items/item-history'
import { ItemRelationsSection } from '~/components/items/item-relations'
import { ItemSharing } from '~/components/items/item-sharing'
import { Maintenance } from '~/components/items/maintenance'
import { isMissing, NotFoundCard } from '~/components/items/not-found'
import { StockControl } from '~/components/items/stock-control'
import { ItemLoansSection } from '~/components/loans/item-loans'
import { TransferAction, TransferBanner } from '~/components/transfers/transfer'
import { buttonVariants } from '~/components/ui/button'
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
		if (context.user.role !== 'guest') void qc.prefetchQuery(principalsQuery())
		try {
			const d = await qc.ensureQueryData(itemQuery(id))
			if (d.permissions.canEdit) void qc.prefetchQuery(maintenanceQuery(id))
			if (d.contentsCount > 0) void qc.prefetchInfiniteQuery(itemListQuery(contentsInput(id)))
			await sections
			return { name: d.item.name }
		} catch (err) {
			if (isMissing(err, ['ITEM_NOT_FOUND', 'NOT_FOUND'])) throw notFound()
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
	actions?: JSX.Element
}) {
	return (
		<section class="page-section" aria-labelledby={props.id}>
			<div class="cluster">
				<h2 id={props.id} class="push-left section-title">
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
	return (
		<Show
			when={q.data}
			fallback={
				<Show when={q.isError}>
					<NotFoundCard kind="item" />
				</Show>
			}
		>
			{(d) => <ItemView detail={d()} />}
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
	const hasFiles = createMemo(() => d().attachments.some((a) => a.kind !== 'photo'))
	const isStock = () => d().type.tracking === 'stock'

	return (
		<article class="stack gap-4" aria-labelledby="item-title">
			<Show when={d().path.length}>
				<div class="small">
					<ItemBreadcrumbs path={d().path} />
				</div>
			</Show>
			<header class="page-header stack">
				<div class="cluster align-start">
					<h1 id="item-title" class="grow break page-title">
						{it().name}
					</h1>
					<Show when={perms().canEdit}>
						<Link
							to="/items/$itemId/edit"
							params={{ itemId: it().id }}
							class={buttonVariants({ variant: 'default' })}
						>
							{m.item_action_edit()}
						</Link>
					</Show>
				</div>
				<div class="cluster small">
					<Pill variant="neutral" icon={typeIconOf(d().type.icon)}>
						{d().type.name}
					</Pill>
					<Pill variant={it().status === 'available' ? 'neutral' : 'accent'}>
						{statusLabel(it().status)}
					</Pill>
					<Show when={it().visibility === 'private'}>
						<Pill variant="neutral">{m.item_visibility_private_short()}</Pill>
					</Show>
					<Show when={it().shortCode}>
						<span class="mono muted" data-testid="short-code">
							<span class="sr-only">{m.item_short_code()}: </span>
							{it().shortCode}
						</span>
						<Link to="/labels" search={{ item: [it().id] }} class="link">
							{m.labels_print_one()}
						</Link>
					</Show>
				</div>
			</header>

			<Show when={perms().canUse}>
				{/* biome-ignore lint/a11y/useSemanticElements: a button group, not a form fieldset */}
				<div class="cluster" role="group" aria-label={m.item_actions()}>
					<MoveAction detail={d()} />
					<StatusAction detail={d()} />
					<Show when={perms().canEdit}>
						<TypeAction detail={d()} />
					</Show>
					<Show when={perms().canChangeOwner}>
						<OwnerAction detail={d()} user={ctx().user} />
					</Show>
					<Show when={perms().canTransfer}>
						<TransferAction detail={d()} user={ctx().user} />
					</Show>
					<Show when={perms().canManage}>
						<VisibilityAction detail={d()} />
						<DeleteAction detail={d()} />
					</Show>
				</div>
			</Show>

			<TransferBanner itemId={it().id} itemName={it().name} />

			<ItemLoansSection detail={d()} user={ctx().user} />

			<Show when={isStock() || it().minQuantity != null}>
				<Section title={m.stock_title()} id="item-stock">
					<StockControl item={it()} canUse={perms().canUse} />
				</Section>
			</Show>

			<Section title={m.attachments_photos()} id="item-photos">
				<PhotoGallery itemId={it().id} level={it().level} />
				<AttachmentUploader itemId={it().id} level={it().level} kinds={['photo']} />
			</Section>

			<Section title={m.item_details()} id="item-details">
				<dl class="pairs">
					<Fact label={m.item_field_owner()} testId="item-owner">
						{d().owner.name}
					</Fact>
					<Fact label={m.item_field_visibility()} testId="item-visibility">
						{it().visibility === 'private'
							? m.items_visibility_private()
							: m.items_visibility_household()}
					</Fact>
					<Fact label={m.item_field_location()}>
						<ItemBreadcrumbs
							path={d().path}
							label={m.item_place_of({ name: it().name })}
						/>
					</Fact>
					<Show
						when={
							!isStock() &&
							it().minQuantity == null &&
							(it().quantity !== 1 || it().unit)
						}
					>
						<Fact label={m.item_field_quantity()}>
							{formatNumber(it().quantity, 3)} {it().unit ?? ''}
							<Show when={it().minQuantity != null}>
								<span class="hint">
									{' '}
									(
									{m.item_min_quantity_short({
										n: formatNumber(it().minQuantity ?? 0, 3),
									})}
									)
								</span>
							</Show>
						</Fact>
					</Show>
					<Show when={it().condition}>
						<Fact label={m.item_field_condition()}>{it().condition}</Fact>
					</Show>
					<Show when={it().acquiredFrom}>
						<Fact label={m.item_field_acquired_from()}>{it().acquiredFrom}</Fact>
					</Show>
					<Show when={it().acquiredOn}>
						{(a) => (
							<Fact label={m.item_field_acquired_on()}>
								{formatDate(`${a()}T12:00:00Z`)}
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
																t.color ?? undefined,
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
				<Show when={it().description}>
					<p class="pre-line">{it().description}</p>
				</Show>
			</Section>

			<Show
				when={
					Object.keys(it().attributes).length || Object.keys(d().hiddenReferences).length
				}
			>
				<Section title={m.item_type_fields({ type: d().type.name })} id="item-attributes">
					<AttributeList
						fields={d().type.effectiveFields}
						attributes={it().attributes}
						userName={(id) => d().references.users[id]}
						itemName={(id) => d().references.items[id]}
						hiddenReferences={d().hiddenReferences}
					/>
				</Section>
			</Show>

			<Show when={d().contentsCount > 0}>
				<Section
					title={m.item_contents({ count: d().contentsCount })}
					id="item-contents"
					actions={
						<Show when={ctx().user.role !== 'guest'}>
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
			<Show when={d().contentsCount === 0 && ctx().user.role !== 'guest'}>
				<p class="small">
					<Link to="/items/new" search={{ container: it().id }} class="link">
						{m.item_add_inside()}
					</Link>
				</p>
			</Show>

			<Show when={perms().canEdit}>
				<Maintenance itemId={it().id} level={it().level} />
			</Show>
			<ItemRelationsSection itemId={it().id} itemName={it().name} />

			<Show when={perms().canEdit || hasFiles()}>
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
						when={perms().canEdit || d().attachments.some((a) => a.kind === 'manual')}
					>
						<div class="stack">
							<h3 class="medium">{m.attachments_manuals()}</h3>
							<AttachmentFileList itemId={it().id} level={it().level} kind="manual" />
						</div>
					</Show>
					<Show when={d().attachments.some((a) => a.kind === 'other')}>
						<div class="stack">
							<h3 class="medium">{m.attachments_others()}</h3>
							<AttachmentFileList itemId={it().id} level={it().level} kind="other" />
						</div>
					</Show>
					<AttachmentUploader
						itemId={it().id}
						level={it().level}
						kinds={['receipt', 'manual', 'other']}
					/>
				</Section>
			</Show>

			<Show when={d().grants}>
				{(g) => (
					<Section title={m.item_share()} id="item-share">
						<ItemSharing
							itemId={it().id}
							itemName={it().name}
							grants={g()}
							owner={d().owner}
							meId={ctx().user.id}
						/>
					</Section>
				)}
			</Show>

			<Section title={m.item_history()} id="item-history">
				<ItemHistory itemId={it().id} fields={d().type.effectiveFields} />
			</Section>
		</article>
	)
}
