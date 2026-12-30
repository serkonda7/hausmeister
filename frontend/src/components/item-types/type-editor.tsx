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
	MULTIPLE_KINDS,
} from 'shared/src/item-types/fields'
import {
	isBuiltinTypeIcon,
	isTypeIcon,
	type TypeIcon as TypeIconName,
} from 'shared/src/item-types/icons'
import { type EffectiveField, flattenTree, type TreeNode } from 'shared/src/item-types/tree'
import {
	createItemTypeInput,
	TRACKING_MODES,
	type TrackingMode,
} from 'shared/src/item-types/type-input'
import { m } from 'shared/src/paraglide/messages'
import { REMINDER_NOTICE_DAYS } from 'shared/src/reminders'
import { generateShortCode } from 'shared/src/short-code'
import {
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	type JSX,
	onCleanup,
	Show,
} from 'solid-js'
import { createStore, produce, unwrap } from 'solid-js/store'
import { Button, buttonVariants } from '~/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card'
import { Checkbox } from '~/components/ui/checkbox'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { Textarea } from '~/components/ui/textarea'
import { showToast } from '~/components/ui/toast'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { cn } from '~/lib/cn'
import { itemTypeErrorMessage } from '~/lib/item-types/errors'
import { itemTypeQuery, typeIconQuery } from '~/lib/item-types/queries'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { AttributesPreviewForm } from './attribute-fields'
import { TypeIcon } from './type-icon'
import { typeOptions } from './type-options'

export type TypeDraft = {
	name: string
	icon: string | null
	tracking: TrackingMode
	parentId: string | null
	fields: FieldDefinition[]
}

type DraftField = { uid: string; saved: boolean; def: FieldDefinition }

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
			draft.fields.map((f) => f.def),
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

	function payloadFields(): FieldDefinition[] {
		return unwrap(draft.fields).map((f) => structuredClone(unwrap(f.def)))
	}

	function validate(): boolean {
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
					const uid = draft.fields[idx]?.uid
					if (uid) addFieldError(uid, issue.message)
				} else if (typeof head === 'string' && !meta[head]) meta[head] = issue.message
			}
		}
		for (const f of draft.fields)
			if (inherited().some((i) => i.key === f.def.key))
				addFieldError(f.uid, m.types_error_key_collision())
		setErrors({ meta, fields: fieldErrors })
		return !invalid && Object.keys(fieldErrors).length === 0
	}

	async function save(confirmAffected?: number) {
		setFormError(null)
		if (!validate()) {
			setFormError(m.types_error_fix_fields())
			queueMicrotask(() => {
				const target = document.querySelector<HTMLElement>(
					'.type-editor [aria-invalid=true], .field-editor-invalid input, .type-editor [role=alert]',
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
				() => rpc.itemTypes.update({ id: props.typeId!, ...base, confirmAffected }),
				{ onError },
			)
			if (!r) return
			if (r.status === 'confirm') {
				setPreviewChanged(confirmAffected !== undefined)
				setPreview(r.preview)
				return
			}
			setPreview(null)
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

	const visible = () => draft.fields.filter((f) => !f.def.hidden)
	const hidden = () => draft.fields.filter((f) => f.def.hidden)
	const indexOf = (uid: string) => draft.fields.findIndex((f) => f.uid === uid)
	let fieldList!: HTMLOListElement
	const [drag, setDrag] = createSignal<{ from: number; to: number }>()

	function reorder(from: number, to: number) {
		const fields = visible()
		const source = fields[from]
		const target = fields[to]
		if (source && target) moveTo(indexOf(source.uid), indexOf(target.uid))
	}

	function dragHandle(field: DraftField, index: () => number) {
		return (
			<Show when={!props.readOnly && visible().length > 1}>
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
							<div class="type-settings">
								<div class="stack gap-1">
									<Label for="type-name">{m.types_name()}</Label>
									<Input
										id="type-name"
										value={draft.name}
										aria-invalid={!!errors().meta.name || undefined}
										aria-describedby={
											errors().meta.name ? 'type-name-error' : undefined
										}
										onInput={(e) => setDraft('name', e.currentTarget.value)}
									/>
									<ErrorText id="type-name-error" text={errors().meta.name} />
								</div>
								<IconPicker
									value={draft.icon}
									error={errors().meta.icon}
									onChange={(name) => {
										setDraft('icon', name)
										if (errors().meta.icon) {
											setErrors((e) => ({
												...e,
												meta: { ...e.meta, icon: '' },
											}))
											setFormError(null)
										}
									}}
								/>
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
							<Show when={!visible().length}>
								<p class="hint">{m.types_no_fields()}</p>
							</Show>
							<ol ref={fieldList} class="stack field-list">
								<For each={visible()}>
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
												position={i() + 1}
												handle={dragHandle(f, i)}
												errors={errors().fields[f.uid]}
												onChange={(def) => setDef(f.uid, def)}
												onHide={() => {
													if (f.saved)
														setDef(f.uid, {
															...unwrap(f.def),
															hidden: true,
														} as FieldDefinition)
													else
														setDraft('fields', (l) =>
															l.filter((x) => x.uid !== f.uid),
														)
												}}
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
							<Show when={hidden().length}>
								<section
									class="stack divided-top"
									aria-labelledby="hidden-fields-heading"
								>
									<h3 id="hidden-fields-heading" class="subheading">
										{m.types_hidden_section()}
									</h3>
									<p class="hint">{m.types_hidden_hint()}</p>
									<ul class="stack">
										<For each={hidden()}>
											{(f: DraftField) => (
												<li class="field-summary field-summary-hidden">
													<span>
														<span class="medium">
															{f.def.label}
															<BuiltinFieldDot
																show={builtin(f.def.key)}
															/>
														</span>{' '}
														<span class="muted">
															· {fieldKindLabel(f.def.kind)}
														</span>
													</span>
													<Button
														variant="outline"
														size="sm"
														onClick={() => {
															const { hidden: _h, ...rest } = unwrap(
																f.def,
															)
															setDef(f.uid, rest as FieldDefinition)
														}}
													>
														{m.types_unhide()}
													</Button>
												</li>
											)}
										</For>
									</ul>
								</section>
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

type IconChoice = { name: TypeIconName; label: () => string }

const iconChoices: IconChoice[] = [
	{ name: 'box', label: m.types_icon_box },
	{ name: 'book', label: m.types_icon_book },
	{ name: 'tool', label: m.types_icon_tool },
	{ name: 'device-laptop', label: m.types_icon_laptop },
	{ name: 'shirt', label: m.types_icon_shirt },
]

/** The icon for a typed Tabler id. Names not saved yet are first loaded by the server. */
function IconPreview(props: { name: string | null }) {
	const saved = props.name
	const [settled, setSettled] = createSignal(saved)
	createEffect(() => {
		const name = props.name
		const timer = setTimeout(() => setSettled(name), 350)
		onCleanup(() => clearTimeout(timer))
	})
	const available = (name: string | null) => !name || name === saved || isBuiltinTypeIcon(name)
	const icon = useQuery(() => {
		const name = settled()
		return {
			...typeIconQuery(name ?? ''),
			enabled: isTypeIcon(name) && !available(name),
		}
	})
	const loaded = () => settled() === props.name && icon.isSuccess
	const failed = () =>
		settled() === props.name && (icon.isError || (!!props.name && !isTypeIcon(props.name)))
	return (
		<span class="type-icon-preview">
			<Show
				when={available(props.name) || loaded()}
				fallback={
					<Show when={failed()}>
						<Icon name="x" size={24} class="muted" />
					</Show>
				}
			>
				<TypeIcon name={props.name} size={24} />
			</Show>
		</span>
	)
}

function IconPicker(props: {
	value: string | null
	error?: string
	onChange: (name: string | null) => void
}) {
	const custom = () => !!props.value && !iconChoices.some((choice) => choice.name === props.value)
	const [editing, setEditing] = createSignal(custom())
	let input: HTMLInputElement | undefined
	return (
		<fieldset class="stack gap-1">
			<legend class="label">{m.types_icon_picker()}</legend>
			<div class="row gap-1">
				<For each={iconChoices}>
					{(choice: IconChoice) => (
						<Button
							size="icon"
							class="grow"
							variant={(props.value ?? 'box') === choice.name ? 'default' : 'outline'}
							aria-pressed={(props.value ?? 'box') === choice.name}
							aria-label={choice.label()}
							title={choice.label()}
							onClick={() => {
								props.onChange(choice.name)
								setEditing(false)
							}}
						>
							<Icon name={choice.name} />
						</Button>
					)}
				</For>
				<Button
					size="icon"
					class="grow gap-1"
					variant={custom() ? 'default' : 'outline'}
					aria-label={m.types_icon()}
					title={m.types_icon()}
					aria-expanded={editing()}
					onClick={() => {
						setEditing(true)
						queueMicrotask(() => input?.select())
					}}
				>
					{m.types_icon_custom()}
					<Icon name="arrow-down" size={14} />
				</Button>
			</div>
			<Show when={editing()}>
				<div class="stack gap-1">
					<div class="split">
						<Label for="type-icon">{m.types_icon()}</Label>
						<a
							class="label link"
							href="https://tabler.io/icons"
							target="_blank"
							rel="noopener noreferrer"
						>
							{m.types_icon_catalogue()}
						</a>
					</div>
					<div class="row">
						<IconPreview name={props.value} />
						<Input
							id="type-icon"
							value={props.value ?? ''}
							placeholder={m.types_icon_example()}
							spellcheck={false}
							autocapitalize="none"
							autocomplete="off"
							aria-invalid={!!props.error || undefined}
							aria-describedby={props.error ? 'type-icon-error' : undefined}
							onInput={(e) =>
								props.onChange(e.currentTarget.value.trim().toLowerCase() || null)
							}
							ref={input}
						/>
					</div>
					<ErrorText id="type-icon-error" text={props.error} />
				</div>
			</Show>
		</fieldset>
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
		<div class="stack gap-1">
			<Label for={props.id}>{props.label}</Label>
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
	position: number
	handle: JSX.Element
	errors?: string[]
	onChange: (def: FieldDefinition) => void
	onHide: () => void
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
		if ('multiple' in d && d.multiple && MULTIPLE_KINDS.includes(kind)) fresh.multiple = true
		props.onChange(fresh as FieldDefinition)
	}
	const id = (s: string) => `${uid()}-${s}`
	const headingId = createUniqueId()
	const [expanded, setExpanded] = createSignal(!props.field.saved || !!props.readOnly)
	const isText = () => def().kind === 'text' || def().kind === 'longtext'
	createEffect(() => {
		if (props.errors?.length) setExpanded(true)
	})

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
					<div class="columns columns-3 gap-3">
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
								<div class="stack gap-1">
									<Label for={id('unit')}>{m.types_field_unit()}</Label>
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
							<div class="stack gap-1">
								<Label for={id('units')}>{m.types_field_units()}</Label>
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
							</div>
						</Show>
					</div>
				)
			case 'date':
				return (
					<div class="columns gap-3">
						<div class="stack gap-1">
							<Label for={id('dmin')}>{m.types_field_min()}</Label>
							<Input
								id={id('dmin')}
								type="date"
								value={d.min ?? ''}
								onChange={(e) => patch({ min: e.currentTarget.value || undefined })}
							/>
						</div>
						<div class="stack gap-1">
							<Label for={id('dmax')}>{m.types_field_max()}</Label>
							<Input
								id={id('dmax')}
								type="date"
								value={d.max ?? ''}
								onChange={(e) => patch({ max: e.currentTarget.value || undefined })}
							/>
						</div>
						<div class="stack gap-1 span-2">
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
					</div>
				)
			case 'select':
			case 'multiselect':
				return (
					<div class="stack gap-1">
						<Label for={id('options')}>{m.types_field_options()}</Label>
						<Textarea
							id={id('options')}
							value={d.options.join('\n')}
							onChange={(e) =>
								patch({
									options: e.currentTarget.value
										.split('\n')
										.map((s) => s.trim())
										.filter(Boolean),
								})
							}
						/>
					</div>
				)
			case 'isbn':
				return (
					<fieldset class="stack gap-1">
						<legend class="label-text">{m.types_field_lookup()}</legend>
						<For each={[...ISBN_LOOKUPS]}>
							{(l) => (
								<Checkbox
									class="control-row"
									label={lookupLabel(l)}
									checked={(d.lookup ?? []).includes(l)}
									onChange={(on: boolean) => {
										const cur = d.lookup ?? []
										const next = on
											? ISBN_LOOKUPS.filter((x) => x === l || cur.includes(x))
											: cur.filter((x) => x !== l)
										patch({ lookup: next.length ? next : undefined })
									}}
								/>
							)}
						</For>
					</fieldset>
				)
			default:
				return null
		}
	}

	return (
		<section
			class={cn('field-editor', !!props.errors?.length && 'field-editor-invalid')}
			aria-labelledby={headingId}
		>
			<div class="row">
				<h3 id={headingId} class="grow">
					<button
						type="button"
						class="field-toggle row focus-ring"
						aria-expanded={expanded()}
						onClick={() => setExpanded(!expanded())}
					>
						<Icon name="chevron-right" size={16} />
						<span class="medium break">
							{expanded()
								? m.types_field_heading({ n: String(props.position) })
								: m.types_field_number({
										n: String(props.position),
										label: def().label,
									})}
							<BuiltinFieldDot show={props.builtin} />
						</span>
						<Show when={!expanded()}>
							<span class="hint">
								{fieldKindLabel(def().kind)}
								{def().required && <> · {m.types_field_required()}</>}
							</span>
						</Show>
					</button>
				</h3>
				{props.handle}
			</div>
			<Show when={expanded()}>
				<div class="field-columns">
					<div class="stack gap-1">
						<Label for={id('label')}>{m.types_field_label()}</Label>
						<Input
							id={id('label')}
							value={def().label}
							onInput={(e) => patch({ label: e.currentTarget.value })}
						/>
					</div>
					<div class="stack gap-1">
						<Label for={id('kind')}>{m.types_field_kind()}</Label>
						<Combobox
							id={id('kind')}
							class="field-kind"
							previewAtCursor
							describedBy={id('kind-hint')}
							value={editorKind()}
							options={editorKinds.map((k) => ({
								value: k,
								label: fieldKindLabel(k),
								preview: () => <p class="small">{kindHelp[k]()}</p>,
							}))}
							onChange={(k) => k && changeKind(k as FieldKind)}
						/>
						<p id={id('kind-hint')} class="fine-print" aria-live="polite">
							{kindHelp[def().kind]()}
						</p>
					</div>
				</div>
				<Show when={!isText()}>{optionsBlock()}</Show>
				<div class="field-columns">
					<div class="stack gap-1">
						<Label for={id('help')}>{m.types_field_help()}</Label>
						<Input
							id={id('help')}
							value={def().help ?? ''}
							onChange={(e) =>
								patch({ help: e.currentTarget.value.trim() || undefined })
							}
						/>
					</div>
					<Show when={isText()}>{optionsBlock()}</Show>
				</div>
				<Show when={!props.readOnly || def().kind !== 'boolean'}>
					<div class="field-footer split">
						<Show when={def().kind !== 'boolean'}>
							<div class="cluster field-flags">
								<Checkbox
									class="control-row"
									label={m.types_field_required()}
									checked={def().required === true}
									onChange={(on: boolean) => patch({ required: on || undefined })}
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
							<Button
								variant="ghost"
								size="sm"
								class="push-right"
								onClick={() => props.onHide()}
							>
								{props.field.saved ? m.types_hide() : m.types_remove_field()}
							</Button>
						</Show>
					</div>
				</Show>
				<Show when={props.errors?.length}>
					<ul class="stack gap-1 error-text medium">
						<For each={props.errors}>{(e) => <li>{e}</li>}</For>
					</ul>
				</Show>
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
