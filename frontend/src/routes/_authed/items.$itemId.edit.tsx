import { createForm } from '@tanstack/solid-form'
// Edit an item (needs `edit`). Optimistic locking made visible: when someone
// else saved in the meantime, the user keeps their input, sees what the other
// person changed, and can reload (drop their input) or reapply their own
// changes on top of the new version. Leaving with unsaved changes asks first.
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, notFound, useNavigate } from '@tanstack/solid-router'
import { formatAttributeValue } from 'shared/src/item-types/display'
import { activeFields, suggestsValues } from 'shared/src/item-types/fields'
import { parseItemsError } from 'shared/src/items/errors'
import type { ItemDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, Show, untrack } from 'solid-js'
import { createStore, reconcile, unwrap } from 'solid-js/store'
import { BackButton } from '~/components/back-button'
import { AttributeFields } from '~/components/item-types/attribute-fields'
import {
	AcquisitionFields,
	applyAttributeErrors,
	focusFirstError,
	ItemBaseFields,
	NameField,
} from '~/components/items/item-form'
import { containerName, LocationPicker, placementInput } from '~/components/items/location-picker'
import { isMissing, NotFoundCard } from '~/components/items/not-found'
import { ItemPageBreadcrumbs } from '~/components/items/page-breadcrumbs'
import { StatusField } from '~/components/items/status-field'
import { useRefreshItems } from '~/components/items/use-item-write'
import { Button } from '~/components/ui/button'
import { PageHeader } from '~/components/ui/page-header'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import {
	BASE_LABEL,
	type BaseErrors,
	baseValuesFromItem,
	changedKeys,
	type EditValues,
	parseBaseValues,
} from '~/lib/items/form'
import { statusLabel } from '~/lib/items/labels'
import { fieldSuggestionsQuery, itemQuery, locationsQuery } from '~/lib/items/queries'
import { rpc, type RpcInput } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

export const Route = createFileRoute('/_authed/items/$itemId/edit')({
	loader: async ({ context, params }) => {
		if (params.itemId.length > 64) throw notFound()
		try {
			void context.queryClient.prefetchQuery(locationsQuery())
			const d = await context.queryClient.ensureQueryData(itemQuery(params.itemId))
			if (d.type.effectiveFields.some(suggestsValues))
				void context.queryClient.prefetchQuery(fieldSuggestionsQuery(d.item.typeId))
			return { name: d.item.name }
		} catch (err) {
			if (isMissing(err, ['ITEM_NOT_FOUND'])) throw notFound()
			throw err
		}
	},
	head: ({ loaderData }) => ({
		meta: [
			{ title: `${m.item_edit_title({ name: loaderData?.name ?? '' })} · ${m.app_name()}` },
		],
	}),
	notFoundComponent: () => <NotFoundCard kind="item" />,
	component: EditItemPage,
})

function EditItemPage() {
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
			{(d) => (
				<div class="stack gap-4">
					<ItemPageBreadcrumbs current={m.item_action_edit()} item={d().item} />
					{/* Not keyed: a refetch (e.g. after a conflict) must not remount the form. */}
					<Show
						when={d().permissions.canEdit}
						fallback={<p role="alert">{m.items_error_forbidden()}</p>}
					>
						<EditForm initial={untrack(d)} latest={d()} />
					</Show>
				</div>
			)}
		</Show>
	)
}

const editLabels = { ...BASE_LABEL, status: m.item_field_status, place: m.item_field_location }
type Snapshot = { version: number; base: EditValues; attributes: Record<string, unknown> }

const pick = <T extends object>(o: T, keys: readonly (keyof T)[]) =>
	Object.fromEntries(keys.map((k) => [k, o[k]])) as Partial<T>

/** `initial` fills the form; `latest` follows refetches, for what depends on the item being lent. */
function EditForm(props: { initial: ItemDetail; latest: ItemDetail }) {
	const qc = useQueryClient()
	const refreshItems = useRefreshItems()
	const navigate = useNavigate()
	const id = untrack(() => props.initial.item.id)
	const fields = untrack(() => props.initial.type.effectiveFields)
	const active = activeFields(fields)
	const activeKeys = new Set(active.map((f) => f.key))
	const onlyActive = (a: Record<string, unknown>) =>
		Object.fromEntries(Object.entries(a).filter(([k]) => activeKeys.has(k)))
	const snap = (d: ItemDetail): Snapshot => ({
		version: d.item.version,
		base: baseValuesFromItem(d),
		// Query data is a store proxy (list values too), which structuredClone cannot copy.
		attributes: onlyActive(unwrap(d.item.attributes)),
	})

	const [snapshot, setSnapshot] = createSignal<Snapshot>(untrack(() => snap(props.initial)))
	const [base, setBase] = createStore<EditValues>(structuredClone(snapshot().base))
	const [errors, setErrors] = createSignal<BaseErrors>({})
	const [busy, setBusy] = createSignal(false)
	const [saved, setSaved] = createSignal(false)
	const [conflict, setConflict] = createSignal<{
		latest: ItemDetail
		theirs: ReturnType<typeof changedKeys>
	} | null>(null)

	const form = createForm(() => ({
		defaultValues: { attributes: structuredClone(snapshot().attributes) },
		onSubmit: ({ value }) => save(value.attributes),
	}))
	const attrValues = form.useStore((s) => s.values.attributes)

	const current = (): Snapshot => ({
		version: snapshot().version,
		base,
		attributes: onlyActive(attrValues() ?? {}),
	})
	const mine = createMemo(() => changedKeys(snapshot(), current()))
	const dirty = () => !saved() && (mine().base.length > 0 || mine().attributes.length > 0)

	useUnsavedChanges(dirty)

	// An item that was stock before its type changed keeps its quantity; show the fields so it can be corrected.
	const hasStock = untrack(() => {
		const { item, type } = props.initial
		return (
			type.tracking === 'stock' ||
			item.minQuantity != null ||
			item.quantity !== 1 ||
			!!item.unit
		)
	})
	const split = () => props.latest.portions !== null
	let parsed: ReturnType<typeof parseBaseValues> | null = null
	async function onSubmit(e?: SubmitEvent) {
		e?.preventDefault()
		if (busy() || conflict() || base.place.containerItemId === '') return
		// A split item's quantity and minimum are changed with the split, not here.
		const values = split() ? { ...base, quantity: '', minQuantity: '' } : base
		parsed = parseBaseValues(values, { withPrice: true, stock: hasStock })
		setErrors(parsed.ok ? {} : parsed.errors)
		await form.handleSubmit()
		if (!parsed.ok) focusFirstError('edit', parsed.errors)
	}

	async function save(attrs: Record<string, unknown>) {
		if (!parsed?.ok) return
		const { quantity: _quantity, minQuantity: _minQuantity, ...rest } = parsed.data
		const data = split() ? rest : parsed.data
		setBusy(true)
		const r = await runAction(
			() =>
				rpc.items.update({
					id,
					version: snapshot().version,
					...data,
					...(mine().base.includes('status') ? { status: base.status } : {}),
					...(mine().base.includes('place') ? placementInput(base.place) : {}),
					attributes: onlyActive(attrs),
				} as RpcInput<'items', 'update'>),
			{
				success: m.item_saved(),
				onError: (err) => {
					const p = parseItemsError(err)
					if (p.code === 'ATTRIBUTES_INVALID') {
						applyAttributeErrors(form, p.fieldErrors, { idPrefix: 'edit-attr' })
					}
					if (p.code === 'VERSION_CONFLICT') {
						void loadConflict()
						return true
					}
					return false
				},
			},
		)
		setBusy(false)
		if (!r) return
		setSaved(true)
		setConflict(null)
		await Promise.all([refreshItems(), qc.invalidateQueries({ queryKey: ['tags'] })])
		await navigate({ to: '/items/$itemId', params: { itemId: id } })
	}

	async function loadConflict() {
		await qc.invalidateQueries({ queryKey: itemQuery(id).queryKey })
		try {
			const latest = await qc.fetchQuery(itemQuery(id))
			setConflict({ latest, theirs: changedKeys(snapshot(), snap(latest)) })
			queueMicrotask(() => document.getElementById('edit-conflict')?.focus())
		} catch (err) {
			if (parseItemsError(err).code === 'ITEM_NOT_FOUND') {
				setSaved(true)
				await navigate({ to: '/items/$itemId', params: { itemId: id } })
			}
		}
	}

	/** Drops the user's input and starts again from the latest version. */
	function reload() {
		const c = conflict()
		if (!c) return
		const s = snap(c.latest)
		setSnapshot(s)
		setBase(reconcile(structuredClone(s.base)))
		form.reset({ attributes: structuredClone(s.attributes) })
		setConflict(null)
		setErrors({})
	}

	/** The user's own changes on top of the latest version, then save. */
	async function reapply() {
		const c = conflict()
		if (!c) return
		const mineNow = mine()
		const cur = current()
		const s = snap(c.latest)
		const nextBase = { ...s.base, ...pick(unwrap(cur.base), mineNow.base) } as EditValues
		const nextAttrs = { ...s.attributes }
		for (const k of mineNow.attributes) {
			if (cur.attributes[k] === undefined) delete nextAttrs[k]
			else nextAttrs[k] = cur.attributes[k]
		}
		setSnapshot(s)
		setBase(reconcile(structuredClone(nextBase)))
		form.reset({ attributes: structuredClone(nextAttrs) })
		setConflict(null)
		await onSubmit()
	}

	const theirValue = (key: keyof EditValues, d: ItemDetail) => {
		if (key === 'status') return statusLabel(d.item.status)
		if (key === 'place')
			return (
				d.path
					.map((c) => (c.kind === 'hidden' ? m.items_hidden_container() : c.name))
					.join(' › ') || m.item_no_location()
			)
		const v = baseValuesFromItem(d)[key]
		return Array.isArray(v) ? v.join(', ') || '—' : v || '—'
	}
	function conflicts(d: ItemDetail, changes: ReturnType<typeof changedKeys>) {
		return [
			...changes.base.map((k) => ({
				label: editLabels[k](),
				value: theirValue(k, d),
				both: mine().base.includes(k),
			})),
			...changes.attributes.map((k) => {
				const field = fields.find((f) => f.key === k)
				return {
					label: field?.label ?? k,
					value: (field && formatAttributeValue(field, d.item.attributes[k])) || '—',
					both: mine().attributes.includes(k),
				}
			}),
		]
	}

	return (
		<div class="stack gap-4">
			<PageHeader title={m.item_edit_title({ name: snapshot().base.name })}>
				<BackButton to="/items/$itemId" params={{ itemId: id }} variant="link" size="sm" />
			</PageHeader>

			<Show when={conflict()}>
				{(c) => (
					<div
						id="edit-conflict"
						role="alert"
						tabIndex={-1}
						class="conflict-box focus-ring"
						data-testid="edit-conflict"
					>
						<p class="medium">{m.item_conflict_title()}</p>
						<p class="small">{m.item_conflict_body()}</p>
						<Show when={c().theirs.base.length + c().theirs.attributes.length > 0}>
							<div class="stack gap-1 small">
								<p class="medium">{m.item_conflict_their_changes()}</p>
								<ul class="bullets">
									<For each={conflicts(c().latest, c().theirs)}>
										{(change) => (
											<li class="break">
												{change.label}: {change.value}
												<Show when={change.both}>
													<span class="danger">
														{' '}
														· {m.item_conflict_both()}
													</span>
												</Show>
											</li>
										)}
									</For>
								</ul>
							</div>
						</Show>
						<div class="cluster">
							<Button onClick={() => void reapply()} disabled={busy()}>
								{m.item_conflict_reapply()}
							</Button>
							<Button variant="outline" onClick={reload} disabled={busy()}>
								{m.item_conflict_reload()}
							</Button>
						</div>
					</div>
				)}
			</Show>

			<form class="stack gap-5 inline-fields" noValidate onSubmit={onSubmit}>
				<NameField
					id="edit-name"
					value={base.name}
					onInput={(v) => setBase('name', v)}
					error={errors().name}
				/>
				<StatusField
					id="edit-status"
					detail={props.latest}
					initial={snapshot().base.status}
					value={base.status}
					onChange={(s) => setBase('status', s)}
				/>
				<LocationPicker
					compact
					id="edit-place"
					value={base.place}
					onChange={(place) => setBase('place', place)}
					excludeItemId={id}
					containerName={containerName(props.initial)}
				/>
				<ItemBaseFields
					idPrefix="edit"
					values={base}
					set={setBase}
					errors={errors()}
					stock={hasStock}
					split={split()}
				/>
				<section class="page-section" aria-labelledby="edit-acquisition-h">
					<h2 id="edit-acquisition-h" class="medium">
						{m.item_acquisition()}
					</h2>
					<AcquisitionFields
						idPrefix="edit"
						values={base}
						set={setBase}
						errors={errors()}
					/>
				</section>
				<Show when={active.length}>
					<section class="page-section" aria-labelledby="edit-attrs-h">
						<h2 id="edit-attrs-h" class="medium">
							{m.item_type_fields({ type: props.initial.type.name })}
						</h2>
						<AttributeFields
							typeId={props.initial.item.typeId}
							form={form}
							fields={fields}
							idPrefix="edit-attr"
							itemName={(i) => props.initial.references.items[i]}
							hiddenReferences={props.initial.hiddenReferences}
						/>
					</section>
				</Show>
				<div class="save-bar cluster gap-2">
					<Button
						type="submit"
						size="lg"
						disabled={busy() || !!conflict() || base.place.containerItemId === ''}
					>
						{busy() ? m.item_saving() : m.common_save()}
					</Button>
					<BackButton to="/items/$itemId" params={{ itemId: id }} />
					<Show when={dirty()}>
						<span class="hint" role="status">
							{m.item_unsaved()}
						</span>
					</Show>
				</div>
			</form>
		</div>
	)
}
