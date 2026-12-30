import { SegmentedControl } from '@serkonda7/solid-components'
// Schema editor for one item type: meta data, own fields (add, reorder, rename,
// hide/unhide, per-kind options), inherited fields read-only, and a live preview
// of the resulting form. Saving an edit that would change stored values opens
// the migration preview dialog first.
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { type } from 'arktype'
import type { ItemTypeSummary, MigrationPreview } from 'backend/src/item-types/service'
import { parseDecimalDe } from 'shared/src/format'
import { fieldKindLabel } from 'shared/src/item-types/display'
import {
	activeFields,
	blankField,
	FIELD_KINDS,
	type FieldDefinition,
	type FieldKind,
	ISBN_LOOKUPS,
	type IsbnLookup,
	isMultiple,
	MULTIPLE_KINDS,
} from 'shared/src/item-types/fields'
import { type EffectiveField, flattenTree, type TreeNode } from 'shared/src/item-types/tree'
import {
	createItemTypeInput,
	TRACKING_MODES,
	type TrackingMode,
} from 'shared/src/item-types/type-input'
import { m } from 'shared/src/paraglide/messages'
import { REMINDER_NOTICE_DAYS } from 'shared/src/reminders'
import { generateShortCode } from 'shared/src/short-code'
import { createMemo, createSignal, createUniqueId, For, type JSX, Show } from 'solid-js'
import { createStore, produce, unwrap } from 'solid-js/store'
import { Button, buttonVariants } from '~/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card'
import { Checkbox } from '~/components/ui/checkbox'
import { Combobox, MultiCombobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { RequiredMark } from '~/components/ui/form-row'
import { Icon, type IconName, iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { showToast } from '~/components/ui/toast'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { cn } from '~/lib/cn'
import { itemTypeErrorMessage } from '~/lib/item-types/errors'
import { itemTypeQuery } from '~/lib/item-types/queries'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { AttributesPreviewForm } from './attribute-fields'
import { IconPicker } from './icon-picker'
import { typeOptions } from './type-options'

export type TypeDraft = {
	name: string
	icon: string | null
	tracking: TrackingMode
	parentId: string | null
	fields: FieldDefinition[]
}

type DraftField = {
	uid: string
	saved: boolean
	def: FieldDefinition
	/** Hidden field to delete for good on the next save. */
	deleted?: boolean
}

export const trackingLabel = (t: TrackingMode) =>
	t === 'stock' ? m.types_tracking_stock() : m.types_tracking_individual()

const lookupLabel = (l: IsbnLookup) =>
	({
		dnb: m.field_lookup_dnb,
		openlibrary: m.field_lookup_openlibrary,
		google: m.field_lookup_google,
	})[l]()

let uidCounter = 0
const nextUid = () => `f${++uidCounter}`

export function TypeEditor(props: {
	mode: 'create' | 'edit'
	typeId?: string
	initial: TypeDraft
	tree: TreeNode<ItemTypeSummary>[]
	readOnly?: boolean
	onSaved: (id: string) => void
}) {
	const queryClient = useQueryClient()
	const [draft, setDraft] = createStore({
		name: props.initial.name,
		icon: props.initial.icon,
		tracking: props.initial.tracking,
		parentId: props.initial.parentId,
		fields: structuredClone(unwrap(props.initial.fields)).map((def): DraftField => ({
			uid: nextUid(),
			saved: props.mode === 'edit',
			def,
		})),
	})
	const [errors, setErrors] = createSignal<{
		meta: Record<string, string>
		fields: Record<string, string[]>
	}>({
		meta: {},
		fields: {},
	})
	/** The one field whose settings are shown. */
	const [openField, setOpenField] = createSignal<string>()
	const [formError, setFormError] = createSignal<string | null>(null)
	const [saving, setSaving] = createSignal(false)
	const [preview, setPreview] = createSignal<MigrationPreview | null>(null)
	const [previewChanged, setPreviewChanged] = createSignal(false)

	// Compare only persisted data. Expanding or reordering back to the original state is harmless.
	const snapshot = () =>
		JSON.stringify([
			draft.name,
			draft.icon,
			draft.tracking,
			draft.parentId,
			draft.fields.map((f) => (f.deleted ? null : f.def)),
		])
	const [saved, setSaved] = createSignal(snapshot())
	const [pendingInput, setPendingInput] = createSignal(false)
	const dirty = () => !props.readOnly && (pendingInput() || snapshot() !== saved())
	useUnsavedChanges(dirty)
	const parentQuery = useQuery(() => ({
		...itemTypeQuery(draft.parentId ?? ''),
		enabled: !!draft.parentId,
	}))
	const inherited = () => (draft.parentId ? (parentQuery.data?.effectiveFields ?? []) : [])
	const defs = () => draft.fields.map((f) => f.def)
	const effective = createMemo(() => [...inherited(), ...defs()])

	// Possible parents: every type except this one and its descendants.
	const parentOptions = createMemo(() => {
		const banned = new Set<string>()
		const mark = (n: TreeNode<ItemTypeSummary>) => {
			banned.add(n.id)
			for (const c of n.children) mark(c)
		}
		const self = flattenTree(props.tree).find((n) => n.id === props.typeId)
		if (self) mark(self)
		return typeOptions(props.tree, (n) => !banned.has(n.id))
	})

	const typesById = createMemo(() => new Map(flattenTree(props.tree).map((n) => [n.id, n])))
	const builtin = (key: string, typeId = props.typeId) =>
		!!typeId && !!typesById().get(typeId)?.builtinFieldKeys.includes(key)

	function addField() {
		// Subtypes may define the same label. Keep identity independent of the label.
		const key = `f_${generateShortCode(20).toLowerCase()}`
		const label = m.types_new_field_label()
		setDraft('fields', (l) => [
			...l,
			{
				uid: nextUid(),
				saved: false,
				def: blankField('text', key, label),
			},
		])
		setOpenField(draft.fields.at(-1)?.uid)
		queueMicrotask(() => {
			const el = document.getElementById(`${draft.fields.at(-1)?.uid}-label`)
			el?.focus()
			if (el instanceof HTMLInputElement) el.select()
		})
	}

	const setDef = (uid: string, def: FieldDefinition) =>
		setDraft(
			'fields',
			(f) => f.uid === uid,
			(f) => ({ ...f, def }),
		)

	function moveTo(from: number, to: number) {
		if (from < 0 || to < 0 || from === to) return
		setDraft(
			'fields',
			produce((l) => {
				const [x] = l.splice(from, 1)
				l.splice(to, 0, x!)
			}),
		)
	}

	const setDeleted = (uid: string, deleted: boolean) =>
		setDraft('fields', (f) => f.uid === uid, 'deleted', deleted)

	const keptFields = () => draft.fields.filter((f) => !f.deleted)

	function payloadFields(): FieldDefinition[] {
		return keptFields().map((f) => structuredClone(unwrap(f.def)))
	}

	function validate(): boolean {
		const kept = keptFields()
		const fields = payloadFields()
		const meta: Record<string, string> = {}
		const r = createItemTypeInput({
			name: draft.name,
			icon: draft.icon,
			tracking: draft.tracking,
			parentId: draft.parentId,
			fields,
		})
		const fieldErrors: Record<string, string[]> = {}
		const addFieldError = (uid: string, msg: string) => {
			fieldErrors[uid] = [...(fieldErrors[uid] ?? []), msg]
		}
		const invalid = r instanceof type.errors
		if (invalid) {
			for (const issue of r.issues) {
				const [head, idx] = issue.path
				if (head === 'fields' && typeof idx === 'number') {
					const uid = kept[idx]?.uid
					if (uid) addFieldError(uid, issue.message)
				} else if (typeof head === 'string' && !meta[head]) meta[head] = issue.message
			}
		}
		for (const f of kept)
			if (inherited().some((i) => i.key === f.def.key))
				addFieldError(f.uid, m.types_error_key_collision())
		setErrors({ meta, fields: fieldErrors })
		const open = openField()
		if (!open || !fieldErrors[open]) {
			const first = draft.fields.find((f) => fieldErrors[f.uid])
			if (first) setOpenField(first.uid)
		}
		return !invalid && Object.keys(fieldErrors).length === 0
	}

	async function save(confirmAffected?: number) {
		setFormError(null)
		if (!validate()) {
			setFormError(m.types_error_fix_fields())
			queueMicrotask(() => {
				const target =
					document.querySelector<HTMLElement>('.type-editor [aria-invalid=true]') ??
					document.querySelector<HTMLElement>(
						'.field-editor-invalid input, .type-editor [role=alert]',
					)
				target?.scrollIntoView({ block: 'center' })
				target?.focus({ preventScroll: true })
			})
			return
		}

		const onError = (err: unknown) => {
			setPreview(null)
			setFormError(itemTypeErrorMessage(err))
			return true
		}
		setSaving(true)
		try {
			const base = {
				name: draft.name,
				icon: draft.icon,
				tracking: draft.tracking,
				parentId: draft.parentId,
				fields: payloadFields(),
			}
			if (props.mode === 'create') {
				const r = await runAction(() => rpc.itemTypes.create(base), {
					onError,
				})
				if (!r) return
				setPendingInput(false)
				setSaved(snapshot())
				await queryClient.invalidateQueries({ queryKey: ['item-types'] })
				showToast({ title: m.types_created(), variant: 'success' })
				props.onSaved(r.id)
				return
			}
			const r = await runAction(
				() =>
					rpc.itemTypes.update({
						id: props.typeId!,
						...base,
						confirmAffected,
						deleteFields: draft.fields.filter((f) => f.deleted).map((f) => f.def.key),
					}),
				{ onError },
			)
			if (!r) return
			if (r.status === 'confirm') {
				setPreviewChanged(confirmAffected !== undefined)
				setPreview(r.preview)
				return
			}
			setPreview(null)
			setDraft('fields', (l) => l.filter((f) => !f.deleted))
			setDraft('fields', (f) => !f.saved, 'saved', true)
			setDraft('name', draft.name.trim())
			setPendingInput(false)
			setSaved(snapshot())
			await queryClient.invalidateQueries({ queryKey: ['item-types'] })
			showToast({
				title: r.migratedItems
					? m.types_saved_migrated({ count: String(r.migratedItems) })
					: m.types_saved(),
				variant: 'success',
			})
			props.onSaved(props.typeId!)
		} finally {
			setSaving(false)
		}
	}

	let fieldList!: HTMLOListElement
	const [drag, setDrag] = createSignal<{ from: number; to: number }>()

	function reorder(from: number, to: number) {
		if (draft.fields[from] && draft.fields[to]) moveTo(from, to)
	}

	function dragHandle(field: DraftField, index: () => number) {
		return (
			<Show when={!props.readOnly && draft.fields.length > 1}>
				<Button
					class="field-grip"
					variant="ghost"
					size="icon"
					aria-label={m.types_move_field({
						label: field.def.label,
						n: String(index() + 1),
					})}
					onPointerDown={(e) => {
						if (!e.isPrimary || e.button !== 0) return
						e.currentTarget.setPointerCapture(e.pointerId)
						setDrag({ from: index(), to: index() })
					}}
					onPointerMove={(e) => {
						if (!drag() || !e.currentTarget.hasPointerCapture(e.pointerId)) return
						const from = index()
						let to = 0
						for (const row of fieldList.children) {
							const rect = row.getBoundingClientRect()
							if (e.clientY < rect.top + rect.height / 2) break
							to++
						}
						// The insertion gap shifts by one when the source is removed.
						setDrag({ from, to: to > from ? to - 1 : to })
					}}
					onPointerUp={(e) => {
						const drop = drag()
						if (!drop || !e.currentTarget.hasPointerCapture(e.pointerId)) return
						setDrag(undefined)
						reorder(drop.from, drop.to)
					}}
					onLostPointerCapture={() => setDrag(undefined)}
					onKeyDown={(e) => {
						if (e.key === 'Escape') setDrag(undefined)
						if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
						e.preventDefault()
						reorder(index(), index() + (e.key === 'ArrowUp' ? -1 : 1))
						e.currentTarget.focus()
					}}
				>
					<Icon name="grip-vertical" size={18} />
				</Button>
			</Show>
		)
	}

	return (
		<div class="type-editor">
			<form
				class="stack gap-4"
				noValidate
				onInput={() => setPendingInput(true)}
				onFocusOut={() => setPendingInput(false)}
				onSubmit={(e) => {
					e.preventDefault()
					void save()
				}}
			>
				<fieldset disabled={props.readOnly || saving()} class="stack gap-4">
					<section class="page-section">
						<div class="stack gap-4">
							<div class="stack gap-1">
								<Label for="type-name">{m.types_name()}</Label>
								<div class="row">
									<IconPicker
										value={draft.icon}
										disabled={props.readOnly || saving()}
										onChange={(name) => setDraft('icon', name)}
									/>
									<Input
										id="type-name"
										value={draft.name}
										aria-invalid={!!errors().meta.name || undefined}
										aria-describedby={
											errors().meta.name ? 'type-name-error' : undefined
										}
										onInput={(e) => setDraft('name', e.currentTarget.value)}
									/>
								</div>
								<ErrorText id="type-name-error" text={errors().meta.name} />
							</div>
							<div class="type-settings">
								<div class="stack gap-1">
									<Label for="type-parent">{m.types_parent()}</Label>
									<Combobox
										id="type-parent"
										value={draft.parentId ?? ''}
										options={parentOptions()}
										emptyLabel={m.types_parent_none()}
										onChange={(v) => setDraft('parentId', v || null)}
									/>
									<p class="fine-print">{m.types_intro()}</p>
								</div>
								<div class="stack gap-1">
									<span id="type-tracking" class="label">
										{m.types_tracking()}
									</span>
									<SegmentedControl
										labelledBy="type-tracking"
										class="type-tracking"
										options={TRACKING_MODES.map((t) => ({
											value: t,
											label: trackingLabel(t),
										}))}
										value={draft.tracking}
										onChange={(t) => setDraft('tracking', t)}
									/>
									<p class="fine-print">
										{draft.tracking === 'stock'
											? m.types_stock_hint()
											: m.types_single_hint()}
									</p>
								</div>
							</div>
						</div>
					</section>

					<section class="page-section type-fields">
						<h2 class="section-title">{m.types_fields()}</h2>
						<div class="stack gap-2">
							<ErrorText text={errors().meta.fields} />
							<Show when={activeFields(inherited()).length}>
								<ul class="stack">
									<For each={activeFields(inherited())}>
										{(f: EffectiveField) => (
											<li class="field-summary field-summary-inherited">
												<span>
													<span class="medium">
														{f.label}
														<BuiltinFieldDot
															show={builtin(f.key, f.sourceTypeId)}
														/>
													</span>{' '}
													<span class="muted">
														· {fieldKindLabel(f.kind)}
													</span>
												</span>
												<Pill variant="neutral">
													{m.types_inherited_from({
														name:
															typesById().get(f.sourceTypeId)?.name ??
															'',
													})}
												</Pill>
											</li>
										)}
									</For>
								</ul>
							</Show>
							<Show when={!draft.fields.length}>
								<p class="hint">{m.types_no_fields()}</p>
							</Show>
							<ol ref={fieldList} class="stack field-list">
								<For each={draft.fields}>
									{(f, i) => (
										<li
											classList={{
												'field-dragging': drag()?.from === i(),
												'field-drop-before':
													drag()?.to === i() && i() < drag()!.from,
												'field-drop-after':
													drag()?.to === i() && i() > drag()!.from,
											}}
										>
											<FieldEditor
												builtin={f.saved && builtin(f.def.key)}
												field={f}
												readOnly={props.readOnly}
												expanded={
													props.readOnly
														? !f.def.hidden
														: openField() === f.uid
												}
												onToggle={() =>
													setOpenField((uid) =>
														uid === f.uid ? undefined : f.uid,
													)
												}
												handle={dragHandle(f, i)}
												errors={errors().fields[f.uid]}
												onChange={(def) => setDef(f.uid, def)}
												onRemove={() =>
													setDraft('fields', (l) =>
														l.filter((x) => x.uid !== f.uid),
													)
												}
												onDelete={(on) => setDeleted(f.uid, on)}
											/>
										</li>
									)}
								</For>
							</ol>
							<Show when={!props.readOnly}>
								<Button variant="outline" onClick={addField}>
									<Icon name="plus" size={16} /> {m.types_add_field()}
								</Button>
							</Show>
						</div>
					</section>
				</fieldset>

				<Show when={!props.readOnly}>
					<div class="stack save-bar save-bar-sticky">
						<Show when={formError()}>
							<p role="alert" tabindex="-1" class="error-text medium">
								{formError()}
							</p>
						</Show>
						<div class="cluster gap-2">
							<Button
								type="submit"
								disabled={saving() || (props.mode === 'edit' && !dirty())}
							>
								{props.mode === 'create' ? m.types_create() : m.common_save()}
							</Button>
							<Link to="/admin/types" class={buttonVariants({ variant: 'outline' })}>
								{m.common_cancel()}
							</Link>
						</div>
					</div>
				</Show>
			</form>

			<aside class="type-editor-preview" aria-labelledby="type-preview-heading">
				<Card>
					<CardHeader>
						<Show when={draft.name.trim()}>
							<p class="hint">{m.types_preview()}</p>
						</Show>
						<CardTitle>
							<h2 class="break" id="type-preview-heading">
								{draft.name.trim() || m.types_preview()}
							</h2>
						</CardTitle>
					</CardHeader>
					<CardContent>
						<div class="stack gap-4">
							<p class="hint">
								{m.types_preview_builtin({
									fields: baseFieldLabels(draft.tracking).join(', '),
								})}
							</p>
							<Show
								when={activeFields(effective()).length}
								fallback={<p class="hint">{m.types_preview_empty()}</p>}
							>
								<AttributesPreviewForm fields={effective()} />
							</Show>
						</div>
					</CardContent>
				</Card>
			</aside>

			<MigrationDialog
				preview={preview()}
				changed={previewChanged()}
				busy={saving()}
				onCancel={() => setPreview(null)}
				onConfirm={() => void save(preview()?.affectedItems)}
			/>
		</div>
	)
}

/** The fields every item has whatever its type (see items/item-form.tsx and items.new.tsx). */
const baseFieldLabels = (tracking: TrackingMode) => [
	m.item_field_name(),
	m.attachments_photos(),
	m.item_field_description(),
	...(tracking === 'stock'
		? [m.item_field_quantity(), m.item_field_unit(), m.item_field_min_quantity()]
		: []),
	m.item_field_condition(),
	m.item_field_tags(),
	m.item_field_acquired_from(),
	m.item_field_acquired_on(),
	m.item_field_price(),
	m.item_new_location(),
	m.item_field_owner(),
	m.item_field_visibility(),
	m.item_field_status(),
]

function ErrorText(props: { id?: string; text?: string }) {
	return (
		<Show when={props.text}>
			<p id={props.id} class="error-text medium">
				{props.text}
			</p>
		</Show>
	)
}

function NumberOption(props: {
	id: string
	label: string
	value: number | undefined
	integer?: boolean
	onChange: (v: number | undefined) => void
}) {
	return (
		<div class="stack">
			<Label class="label-text" for={props.id}>
				{props.label}
			</Label>
			<Input
				id={props.id}
				inputmode={props.integer ? 'numeric' : 'decimal'}
				value={props.value === undefined ? '' : String(props.value).replace('.', ',')}
				onChange={(e) => {
					const n = parseDecimalDe(e.currentTarget.value)
					props.onChange(n === null ? undefined : props.integer ? Math.trunc(n) : n)
				}}
			/>
		</div>
	)
}

function editorKindFor(kind: FieldKind) {
	if (kind === 'integer') return 'decimal'
	if (kind === 'multiselect') return 'select'
	return kind
}
const editorKinds = FIELD_KINDS.filter((kind) => editorKindFor(kind) === kind)
const kindHelp = {
	text: m.types_kind_text_hint,
	longtext: m.types_kind_longtext_hint,
	integer: m.types_kind_integer_hint,
	decimal: m.types_kind_decimal_hint,
	measure: m.types_kind_measure_hint,
	rating: m.types_kind_rating_hint,
	boolean: m.types_kind_boolean_hint,
	date: m.types_kind_date_hint,
	select: m.types_kind_select_hint,
	multiselect: m.types_kind_multiselect_hint,
	url: m.types_kind_url_hint,
	isbn: m.types_kind_isbn_hint,
	user: m.types_kind_user_hint,
	item: m.types_kind_item_hint,
} as const

const kindIcons: Record<FieldKind, IconName> = {
	text: 'typography',
	longtext: 'align-left',
	integer: 'hash',
	decimal: 'hash',
	measure: 'ruler',
	rating: 'star',
	boolean: 'checkbox',
	date: 'calendar',
	select: 'list',
	multiselect: 'list',
	url: 'link',
	isbn: 'barcode',
	user: 'user',
	item: 'box',
}

/** What a closed row says about its field: the options of a choice, else the kind with its units. */
function fieldSummary(def: FieldDefinition): string {
	const parts: string[] = []
	if (def.kind === 'select' || def.kind === 'multiselect') parts.push(def.options.join(', '))
	else parts.push(fieldKindLabel(def.kind))
	if (def.kind === 'measure') parts.push(def.units.join(', '))
	if ((def.kind === 'integer' || def.kind === 'decimal') && def.unit) parts.push(def.unit)
	if (isMultiple(def)) parts.push(m.types_field_summary_multiple())
	return parts.filter(Boolean).join(' · ')
}

/** The options of a choice as chips: typed names are added, dragging sorts them. */
function OptionsInput(props: {
	id: string
	value: readonly string[]
	invalid: boolean
	onChange: (options: string[]) => void
}) {
	const add = (names: string[]) =>
		props.onChange([
			...new Set([...props.value, ...names.map((s) => s.trim()).filter(Boolean)]),
		])
	return (
		<div
			onPaste={(e) => {
				// A pasted list becomes one option per line.
				const lines = e.clipboardData?.getData('text/plain').split(/\r?\n/) ?? []
				if (lines.length < 2) return
				e.preventDefault()
				add(lines)
			}}
		>
			<MultiCombobox
				id={props.id}
				values={[...props.value]}
				options={props.value.map((o) => ({ value: o, label: o }))}
				invalid={props.invalid}
				sortable
				placeholder={m.types_field_option_placeholder()}
				searchLabel={m.types_field_option_placeholder()}
				noMatchesLabel={m.types_field_option_placeholder()}
				onChange={props.onChange}
				onAdd={(name) => add([name])}
			/>
		</div>
	)
}

function BuiltinFieldDot(props: { show: boolean }) {
	return (
		<Show when={props.show}>
			<span class="builtin-field-dot" title={m.types_builtin_field()}>
				<span class="sr-only"> {m.types_builtin_field()}</span>
			</span>
		</Show>
	)
}

function FieldEditor(props: {
	builtin: boolean
	field: DraftField
	readOnly?: boolean
	expanded: boolean
	onToggle: () => void
	handle: JSX.Element
	errors?: string[]
	onChange: (def: FieldDefinition) => void
	/** Drops a field that was never saved. */
	onRemove: () => void
	/** Marks a hidden field for deletion on the next save, or takes that back. */
	onDelete: (deleted: boolean) => void
}) {
	const uid = () => props.field.uid
	const def = () => props.field.def
	const patch = (p: Record<string, unknown>) => {
		const next: Record<string, unknown> = { ...unwrap(def()), ...p }
		for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]
		props.onChange(next as FieldDefinition)
	}
	const any = () => def() as Record<string, unknown> & FieldDefinition
	const editorKind = () => editorKindFor(def().kind)
	const setInteger = (on: boolean) => {
		const d = def()
		if (d.kind !== 'decimal' && d.kind !== 'integer') return
		// Keep the same set of allowed whole numbers when bounds are fractional.
		patch({
			kind: on ? 'integer' : 'decimal',
			min: on && d.min !== undefined ? Math.ceil(d.min) : d.min,
			max: on && d.max !== undefined ? Math.floor(d.max) : d.max,
		})
	}
	const changeKind = (kind: FieldKind) => {
		if (kind === editorKind()) return
		const d = def()
		const fresh = blankField(kind, d.key, d.label) as Record<string, unknown>
		if (d.required && kind !== 'boolean') fresh.required = true
		if (d.help) fresh.help = d.help
		if (d.hidden) fresh.hidden = true
		if ('multiple' in d && d.multiple && MULTIPLE_KINDS.includes(kind)) fresh.multiple = true
		props.onChange(fresh as FieldDefinition)
	}
	const id = (s: string) => `${uid()}-${s}`
	const headingId = createUniqueId()

	const optionsBlock = (): JSX.Element => {
		const d = def()
		switch (d.kind) {
			case 'text':
			case 'longtext':
				return (
					<NumberOption
						id={id('maxlen')}
						label={m.types_field_max_length()}
						integer
						value={d.maxLength}
						onChange={(v) => patch({ maxLength: v && v > 0 ? v : undefined })}
					/>
				)
			case 'integer':
			case 'decimal':
			case 'measure':
				return (
					<>
						<NumberOption
							id={id('min')}
							label={m.types_field_min()}
							integer={d.kind === 'integer'}
							value={d.min}
							onChange={(v) => patch({ min: v })}
						/>
						<NumberOption
							id={id('max')}
							label={m.types_field_max()}
							integer={d.kind === 'integer'}
							value={d.max}
							onChange={(v) => patch({ max: v })}
						/>
						<Show
							when={d.kind === 'measure'}
							fallback={
								<div class="stack">
									<Label class="label-text" for={id('unit')}>
										{m.types_field_unit()}
									</Label>
									<Input
										id={id('unit')}
										value={(any().unit as string | undefined) ?? ''}
										onChange={(e) =>
											patch({
												unit: e.currentTarget.value.trim() || undefined,
											})
										}
									/>
								</div>
							}
						>
							<div class="stack">
								<Label class="label-text" for={id('units')}>
									{m.types_field_units()}
								</Label>
								<Input
									id={id('units')}
									value={((any().units as string[] | undefined) ?? []).join(', ')}
									onChange={(e) =>
										patch({
											units: e.currentTarget.value
												.split(',')
												.map((s) => s.trim())
												.filter(Boolean),
										})
									}
								/>
								<p class="fine-print">{m.types_field_units_hint()}</p>
							</div>
						</Show>
					</>
				)
			case 'date':
				return (
					<>
						<div class="stack">
							<Label class="label-text" for={id('dmin')}>
								{m.types_field_min()}
							</Label>
							<Input
								id={id('dmin')}
								type="date"
								value={d.min ?? ''}
								onChange={(e) => patch({ min: e.currentTarget.value || undefined })}
							/>
						</div>
						<div class="stack">
							<Label class="label-text" for={id('dmax')}>
								{m.types_field_max()}
							</Label>
							<Input
								id={id('dmax')}
								type="date"
								value={d.max ?? ''}
								onChange={(e) => patch({ max: e.currentTarget.value || undefined })}
							/>
						</div>
						<div class="stack field-indent">
							<Checkbox
								class="control-row"
								label={m.types_field_reminder()}
								checked={d.reminder === true}
								onChange={(on: boolean) => patch({ reminder: on || undefined })}
							/>
							<p class="fine-print">
								{m.types_field_reminder_hint({
									days: String(REMINDER_NOTICE_DAYS),
								})}
							</p>
						</div>
					</>
				)
			case 'select':
			case 'multiselect':
				return (
					<div class="stack">
						<Label class="label-text" for={id('options')}>
							{m.types_field_options()}
						</Label>
						<OptionsInput
							id={id('options')}
							value={d.options}
							invalid={!!props.errors?.length && !d.options.length}
							onChange={(options) => patch({ options })}
						/>
					</div>
				)
			case 'isbn':
				return (
					<div class="stack" role="group" aria-labelledby={id('lookup')}>
						<span id={id('lookup')} class="label-text">
							{m.types_field_lookup()}
						</span>
						<div>
							<For each={[...ISBN_LOOKUPS]}>
								{(l) => (
									<Checkbox
										class="control-row"
										label={lookupLabel(l)}
										checked={(d.lookup ?? []).includes(l)}
										onChange={(on: boolean) => {
											const cur = d.lookup ?? []
											const next = on
												? ISBN_LOOKUPS.filter(
														(x) => x === l || cur.includes(x),
													)
												: cur.filter((x) => x !== l)
											patch({ lookup: next.length ? next : undefined })
										}}
									/>
								)}
							</For>
						</div>
					</div>
				)
			default:
				return null
		}
	}

	return (
		<section
			class={cn(
				'field-editor',
				def().hidden && 'field-editor-hidden',
				!!props.errors?.length && 'field-editor-invalid',
			)}
			aria-labelledby={headingId}
		>
			<div class="field-head">
				{props.handle}
				<h3 id={headingId} class="grow">
					<button
						type="button"
						class="field-toggle focus-ring"
						aria-expanded={props.expanded}
						onClick={() => props.onToggle()}
					>
						<Icon name={kindIcons[def().kind]} size={18} />
						<span class="field-name medium break">
							{def().label.trim() || m.types_new_field_label()}
							<Show when={def().required && def().kind !== 'boolean'}>
								<RequiredMark />
							</Show>
							<BuiltinFieldDot show={props.builtin} />
						</span>
						<span class="field-digest hint">{fieldSummary(def())}</span>
						<Show when={def().hidden}>
							<Pill
								variant="neutral"
								tone={props.field.deleted ? 'destructive' : undefined}
								icon={iconOf(props.field.deleted ? 'trash' : 'eye-off')}
								class="field-state"
							>
								{props.field.deleted
									? m.types_field_deleting()
									: m.types_field_hidden()}
							</Pill>
						</Show>
						<Icon name="chevron-down" size={16} class="field-chevron" />
					</button>
				</h3>
			</div>
			<Show when={props.expanded && props.field.deleted}>
				<div class="field-body">
					<div class="split">
						<p class="error-text">{m.types_delete_field_pending()}</p>
						<Button variant="outline" size="sm" onClick={() => props.onDelete(false)}>
							{m.types_delete_field_undo()}
						</Button>
					</div>
				</div>
			</Show>
			<Show when={props.expanded && !props.field.deleted}>
				<div class="field-body inline-fields">
					<Show when={def().hidden}>
						<p class="hint">{m.types_hidden_hint()}</p>
					</Show>
					<div class="stack">
						<Label class="label-text" for={id('label')}>
							{m.types_field_label()}
						</Label>
						<Input
							id={id('label')}
							value={def().label}
							onInput={(e) => patch({ label: e.currentTarget.value })}
						/>
					</div>
					<div class="stack">
						<Label class="label-text" for={id('kind')}>
							{m.types_field_kind()}
						</Label>
						<Combobox
							id={id('kind')}
							class="field-kind"
							previewAtCursor
							describedBy={id('kind-hint')}
							value={editorKind()}
							options={editorKinds.map((k) => ({
								value: k,
								label: fieldKindLabel(k),
								icon: iconOf(kindIcons[k]),
								preview: () => <p class="small">{kindHelp[k]()}</p>,
							}))}
							onChange={(k) => k && changeKind(k as FieldKind)}
						/>
						<p id={id('kind-hint')} class="fine-print" aria-live="polite">
							{kindHelp[def().kind]()}
						</p>
					</div>
					{optionsBlock()}
					<div class="stack">
						<Label class="label-text" for={id('help')}>
							{m.types_field_help()}
						</Label>
						<Input
							id={id('help')}
							value={def().help ?? ''}
							onChange={(e) =>
								patch({ help: e.currentTarget.value.trim() || undefined })
							}
						/>
					</div>
					<Show when={!props.readOnly || def().kind !== 'boolean'}>
						<div class="field-indent split">
							<Show when={def().kind !== 'boolean'}>
								<div class="cluster field-flags">
									<Checkbox
										class="control-row"
										label={m.types_field_required()}
										checked={def().required === true}
										onChange={(on: boolean) =>
											patch({ required: on || undefined })
										}
									/>
									<Show when={editorKind() === 'decimal'}>
										<Checkbox
											class="control-row"
											label={m.types_field_integer_only()}
											checked={def().kind === 'integer'}
											onChange={setInteger}
										/>
									</Show>
									<Show when={editorKind() === 'select'}>
										<Checkbox
											class="control-row"
											label={m.field_kind_multiselect()}
											checked={def().kind === 'multiselect'}
											onChange={(on) =>
												patch({ kind: on ? 'multiselect' : 'select' })
											}
										/>
									</Show>
									<Show when={MULTIPLE_KINDS.includes(def().kind)}>
										<Checkbox
											class="control-row"
											label={m.types_field_multiple()}
											checked={any().multiple === true}
											onChange={(on: boolean) =>
												patch({ multiple: on || undefined })
											}
										/>
									</Show>
									<Show when={def().kind === 'text'}>
										<Checkbox
											class="control-row"
											label={m.types_field_suggest_values()}
											checked={any().suggestValues === true}
											onChange={(on: boolean) =>
												patch({ suggestValues: on || undefined })
											}
										/>
									</Show>
								</div>
							</Show>
							<Show when={!props.readOnly}>
								<div class="cluster gap-2 push-right">
									<Show when={def().hidden && !props.builtin}>
										<Button
											variant="ghost"
											size="sm"
											class="danger"
											onClick={() => props.onDelete(true)}
										>
											<Icon name="trash" size={16} />
											{m.types_delete_field()}
										</Button>
									</Show>
									<Show
										when={props.field.saved}
										fallback={
											<Button
												variant="ghost"
												size="sm"
												onClick={() => props.onRemove()}
											>
												<Icon name="trash" size={16} />
												{m.types_remove_field()}
											</Button>
										}
									>
										<Button
											variant={def().hidden ? 'outline' : 'ghost'}
											size="sm"
											onClick={() =>
												patch({ hidden: def().hidden ? undefined : true })
											}
										>
											<Icon
												name={def().hidden ? 'eye' : 'eye-off'}
												size={16}
											/>
											{def().hidden ? m.types_unhide() : m.types_hide()}
										</Button>
									</Show>
								</div>
							</Show>
						</div>
					</Show>
				</div>
			</Show>
			<Show when={props.errors?.length}>
				<div class="field-errors">
					<ul class="field-indent stack gap-1 error-text medium">
						<For each={props.errors}>{(e) => <li>{e}</li>}</For>
					</ul>
				</div>
			</Show>
		</section>
	)
}

function MigrationDialog(props: {
	preview: MigrationPreview | null
	changed: boolean
	busy: boolean
	onCancel: () => void
	onConfirm: () => void
}) {
	return (
		<Modal
			open={!!props.preview}
			onClose={() => props.onCancel()}
			title={m.types_migration_title()}
			footer={
				<DialogActions onCancel={props.onCancel}>
					<Button variant="destructive" disabled={props.busy} onClick={props.onConfirm}>
						{m.types_migration_confirm()}
					</Button>
				</DialogActions>
			}
		>
			<p class="hint">
				{m.types_migration_body({
					count: String(props.preview?.affectedItems ?? 0),
				})}
			</p>
			<Show when={props.changed}>
				<p role="alert" tabindex="-1" class="error-text medium">
					{m.types_migration_changed()}
				</p>
			</Show>
			<ul class="stack gap-1 bullets small">
				<For each={props.preview?.byKey ?? []}>
					{(k: MigrationPreview['byKey'][number]) => (
						<>
							<Show when={k.removed}>
								<li>
									{k.removed === 1
										? m.types_migration_lose_one({
												label: k.label,
											})
										: m.types_migration_lose_other({
												count: String(k.removed),
												label: k.label,
											})}
								</li>
							</Show>
							<Show when={k.converted}>
								<li>
									{k.converted === 1
										? m.types_migration_convert_one({ label: k.label })
										: m.types_migration_convert_other({
												count: String(k.converted),
												label: k.label,
											})}
								</li>
							</Show>
						</>
					)}
				</For>
			</ul>
		</Modal>
	)
}
