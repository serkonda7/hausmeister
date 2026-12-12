// Schema editor for one item type: meta data, own fields (add, reorder, rename,
// hide/unhide, per-kind options), inherited fields read-only, and a live preview
// of the resulting form. Saving an edit that would change stored values opens
// the migration preview dialog first.

import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { Link, useBlocker } from '@tanstack/solid-router'
import { type } from 'arktype'
import type { ItemTypeSummary, MigrationPreview } from 'backend/src/item-types/service'
import { parseDecimalDe } from 'shared/src/format'
import { fieldKindLabel, sizeSystemLabel } from 'shared/src/item-types/display'
import {
	activeFields,
	blankField,
	FIELD_KINDS,
	type FieldDefinition,
	type FieldKind,
	ISBN_LOOKUPS,
	type IsbnLookup,
	MULTIPLE_KINDS,
	SIZE_SYSTEMS,
	type SizeSystem,
} from 'shared/src/item-types/fields'
import { TYPE_ICON_KEYS } from 'shared/src/item-types/icons'
import { type EffectiveField, flattenTree, type TreeNode } from 'shared/src/item-types/tree'
import {
	createItemTypeInput,
	suggestKey,
	TRACKING_MODES,
	type TrackingMode,
} from 'shared/src/item-types/type-input'
import { m } from 'shared/src/paraglide/messages'
import { WARRANTY_NOTICE_DAYS } from 'shared/src/warranty'
import {
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	type JSX,
	Show,
} from 'solid-js'
import { createStore, produce, unwrap } from 'solid-js/store'
import { Button, buttonVariants } from '~/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card'
import { Checkbox } from '~/components/ui/checkbox'
import { Combobox } from '~/components/ui/combobox'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { Textarea } from '~/components/ui/textarea'
import { showToast } from '~/components/ui/toast'
import { cn } from '~/lib/cn'
import { itemTypeErrorMessage } from '~/lib/item-types/errors'
import { TYPE_ICON_NAMES, typeIconName } from '~/lib/item-types/icons'
import { itemTypeQuery } from '~/lib/item-types/queries'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { AttributesPreviewForm } from './attribute-fields'
import { typeOptions } from './type-options'

export type TypeDraft = {
	key: string
	name: string
	icon: string | null
	tracking: TrackingMode
	parentId: string | null
	fields: FieldDefinition[]
}

type DraftField = { uid: string; saved: boolean; keyTouched: boolean; def: FieldDefinition }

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
		key: props.initial.key,
		name: props.initial.name,
		icon: props.initial.icon,
		tracking: props.initial.tracking,
		parentId: props.initial.parentId,
		keyTouched: props.mode === 'edit',
		fields: structuredClone(unwrap(props.initial.fields)).map(
			(def): DraftField => ({
				uid: nextUid(),
				saved: props.mode === 'edit',
				keyTouched: true,
				def,
			}),
		),
	})
	const [errors, setErrors] = createSignal<{
		meta: Record<string, string>
		fields: Record<string, string[]>
	}>({
		meta: {},
		fields: {},
	})
	const [formError, setFormError] = createSignal<string | null>(null)
	const [choosingIcon, setChoosingIcon] = createSignal(false)
	const [editingKey, setEditingKey] = createSignal(false)
	const [saving, setSaving] = createSignal(false)
	const [preview, setPreview] = createSignal<MigrationPreview | null>(null)
	const [previewChanged, setPreviewChanged] = createSignal(false)

	// Compare only persisted data. Expanding or reordering back to the original state is harmless.
	const snapshot = () =>
		JSON.stringify([
			draft.name,
			draft.key,
			draft.icon,
			draft.tracking,
			draft.parentId,
			draft.fields.map((f) => f.def),
		])
	const [saved, setSaved] = createSignal(snapshot())
	const [pendingInput, setPendingInput] = createSignal(false)
	const dirty = () => !props.readOnly && (pendingInput() || snapshot() !== saved())
	useBlocker({
		shouldBlockFn: () => dirty() && !window.confirm(m.item_leave_confirm()),
		enableBeforeUnload: dirty,
	})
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

	const typeNames = createMemo(() => new Map(flattenTree(props.tree).map((n) => [n.id, n.name])))
	function uniqueKey(base: string, exceptUid?: string) {
		const taken = new Set([
			...inherited().map((f) => f.key),
			...draft.fields.filter((f) => f.uid !== exceptUid).map((f) => f.def.key),
		])
		const b = base || 'field'
		let k = b
		for (let i = 2; taken.has(k); i++) k = `${b.slice(0, 44)}_${i}`
		return k
	}

	function addField() {
		const label = m.types_new_field_label()
		const key = uniqueKey(suggestKey(label) || 'field')
		setDraft('fields', (l) => [
			...l,
			{
				uid: nextUid(),
				saved: false,
				keyTouched: false,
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
			key: draft.key,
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
				addFieldError(f.uid, m.types_error_key_collision({ key: f.def.key }))
		if (props.mode === 'create' && flattenTree(props.tree).some((t) => t.key === draft.key))
			meta.key = m.types_error_key_taken()
		if (meta.key) setEditingKey(true)
		setErrors({ meta, fields: fieldErrors })
		return !invalid && !meta.key && Object.keys(fieldErrors).length === 0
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
				const r = await runAction(() => rpc.itemTypes.create({ key: draft.key, ...base }), {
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
					<Card>
						<CardHeader>
							<CardTitle>
								<h2>{m.types_basic()}</h2>
							</CardTitle>
						</CardHeader>
						<CardContent class="stack gap-4">
							<div class="row align-start gap-3">
								<div class="stack gap-1">
									<span class="label">{m.types_icon()}</span>
									<Button
										variant="outline"
										aria-label={m.types_icon()}
										aria-expanded={choosingIcon()}
										onClick={() => setChoosingIcon(!choosingIcon())}
									>
										<Icon name={typeIconName(draft.icon)} size={21} />
										<Icon name="chevron-right" size={14} class="type-chevron" />
									</Button>
								</div>
								<div class="stack grow gap-1">
									<Label for="type-name">{m.types_name()}</Label>
									<Input
										id="type-name"
										value={draft.name}
										aria-invalid={!!errors().meta.name || undefined}
										aria-describedby={
											errors().meta.name ? 'type-name-error' : undefined
										}
										onInput={(e) => {
											setDraft('name', e.currentTarget.value)
											if (props.mode === 'create' && !draft.keyTouched)
												setDraft('key', suggestKey(e.currentTarget.value))
										}}
									/>
									<ErrorText id="type-name-error" text={errors().meta.name} />
								</div>
							</div>
							<Show when={choosingIcon()}>
								<IconPicker
									value={draft.icon}
									onChange={(i) => setDraft('icon', i)}
								/>
							</Show>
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

							<Show
								when={props.mode === 'create' && !props.readOnly}
								fallback={
									<p class="hint">
										{m.types_key()} · <code>{draft.key}</code>
									</p>
								}
							>
								<div class="stack gap-1">
									<button
										type="button"
										class="row type-key-toggle focus-ring"
										aria-expanded={editingKey()}
										onClick={() => setEditingKey(!editingKey())}
									>
										<Icon name="chevron-right" size={14} class="type-chevron" />
										<span>{m.types_key()}</span>
										<code class="truncate">
											{draft.key || m.types_key_auto()}
										</code>
									</button>
									<Show when={editingKey()}>
										<Label class="sr-only" for="type-key">
											{m.types_key()}
										</Label>
										<Input
											id="type-key"
											value={draft.key}
											autocapitalize="none"
											spellcheck={false}
											aria-invalid={!!errors().meta.key || undefined}
											aria-describedby={
												errors().meta.key
													? 'type-key-error'
													: 'type-key-help'
											}
											onInput={(e) => {
												setDraft({
													key: e.currentTarget.value,
													keyTouched: true,
												})
											}}
										/>

										<p id="type-key-help" class="fine-print">
											{m.types_key_help()}
										</p>
										<ErrorText id="type-key-error" text={errors().meta.key} />
									</Show>
								</div>
							</Show>
						</CardContent>
					</Card>

					<Card class="type-fields">
						<CardHeader>
							<CardTitle>
								<h2>{m.types_fields()}</h2>
							</CardTitle>
						</CardHeader>
						<CardContent class="stack gap-2">
							<ErrorText text={errors().meta.fields} />
							<Show when={activeFields(inherited()).length}>
								<ul class="stack">
									<For each={activeFields(inherited())}>
										{(f: EffectiveField) => (
											<li class="field-summary field-summary-inherited">
												<span>
													<span class="medium">{f.label}</span>{' '}
													<span class="muted">
														· {fieldKindLabel(f.kind)} ·{' '}
														<code>{f.key}</code>
													</span>
												</span>
												<Pill variant="neutral">
													{m.types_inherited_from({
														name: typeNames().get(f.sourceTypeId) ?? '',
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
							<ol class="stack gap-2">
								<For each={visible()}>
									{(f, i) => (
										<li>
											<FieldEditor
												field={f}
												readOnly={props.readOnly}
												position={i() + 1}
												isFirst={i() === 0}
												isLast={i() === visible().length - 1}
												errors={errors().fields[f.uid]}
												onChange={(def) => setDef(f.uid, def)}
												onLabel={(label) => {
													const def = { ...unwrap(f.def), label }
													if (!f.saved && !f.keyTouched)
														def.key = uniqueKey(
															suggestKey(label),
															f.uid,
														)
													setDef(f.uid, def as FieldDefinition)
												}}
												onKey={(key) => {
													setDraft(
														'fields',
														(x) => x.uid === f.uid,
														'keyTouched',
														true,
													)
													setDef(f.uid, {
														...unwrap(f.def),
														key,
													} as FieldDefinition)
												}}
												onMove={(dir) => {
													// Move past the neighbouring visible field (hidden ones keep their place).
													const other = visible()[i() + dir]
													if (other)
														moveTo(indexOf(f.uid), indexOf(other.uid))
													queueMicrotask(() =>
														document
															.getElementById(
																`${f.uid}-${dir < 0 ? 'up' : 'down'}`,
															)
															?.focus(),
													)
												}}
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
														<span class="medium">{f.def.label}</span>{' '}
														<span class="muted">
															· {fieldKindLabel(f.def.kind)} ·{' '}
															<code>{f.def.key}</code>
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
						</CardContent>
					</Card>
				</fieldset>

				<Show when={!props.readOnly}>
					<div class="stack save-bar save-bar-sticky">
						<Show when={formError()}>
							<p role="alert" tabindex="-1" class="error-text medium">
								{formError()}
							</p>
						</Show>
						<div class="split">
							<Link to="/admin/types" class={buttonVariants({ variant: 'ghost' })}>
								{m.common_cancel()}
							</Link>
							<Button
								type="submit"
								disabled={saving() || (props.mode === 'edit' && !dirty())}
							>
								{props.mode === 'create' ? m.types_create() : m.common_save()}
							</Button>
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
								<Icon name={typeIconName(draft.icon)} class="icon-inline" />
								{draft.name.trim() || m.types_preview()}
							</h2>
						</CardTitle>
					</CardHeader>
					<CardContent>
						<Show
							when={activeFields(effective()).length}
							fallback={<p class="hint">{m.types_preview_empty()}</p>}
						>
							<AttributesPreviewForm fields={effective()} />
						</Show>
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

function ErrorText(props: { id?: string; text?: string }) {
	return (
		<Show when={props.text}>
			<p id={props.id} class="error-text medium">
				{props.text}
			</p>
		</Show>
	)
}

function IconPicker(props: { value: string | null; onChange: (v: string) => void }) {
	return (
		<fieldset class="stack">
			<legend class="sr-only">{m.types_icon()}</legend>
			<div class="cluster gap-1">
				<For each={TYPE_ICON_KEYS}>
					{(k) => (
						<label class="relative" title={k}>
							<input
								type="radio"
								name="type-icon"
								value={k}
								class="sr-only icon-choice-input"
								aria-label={k}
								checked={props.value === k}
								onChange={() => props.onChange(k)}
							/>
							<span aria-hidden="true" class="icon-choice">
								<Icon name={TYPE_ICON_NAMES[k]} size={24} />
							</span>
						</label>
					)}
				</For>
			</div>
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

const kindHelp = {
	text: m.types_kind_text_hint,
	longtext: m.types_kind_longtext_hint,
	integer: m.types_kind_integer_hint,
	decimal: m.types_kind_decimal_hint,
	measure: m.types_kind_measure_hint,
	boolean: m.types_kind_boolean_hint,
	date: m.types_kind_date_hint,
	select: m.types_kind_select_hint,
	multiselect: m.types_kind_multiselect_hint,
	url: m.types_kind_url_hint,
	isbn: m.types_kind_isbn_hint,
	barcode: m.types_kind_barcode_hint,
	color: m.types_kind_color_hint,
	size: m.types_kind_size_hint,
	user: m.types_kind_user_hint,
	item: m.types_kind_item_hint,
} as const

function FieldEditor(props: {
	field: DraftField
	readOnly?: boolean
	position: number
	isFirst: boolean
	isLast: boolean
	errors?: string[]
	onChange: (def: FieldDefinition) => void
	onLabel: (label: string) => void
	onKey: (key: string) => void
	onMove: (dir: -1 | 1) => void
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
	const changeKind = (kind: FieldKind) => {
		const d = def()
		const fresh = blankField(kind, d.key, d.label) as Record<string, unknown>
		if (d.required && kind !== 'boolean') fresh.required = true
		if (d.help) fresh.help = d.help
		if ('multiple' in d && d.multiple && MULTIPLE_KINDS.includes(kind)) fresh.multiple = true
		if ((kind === 'select' || kind === 'multiselect') && 'options' in d)
			fresh.options = [...d.options]
		props.onChange(fresh as FieldDefinition)
	}
	const id = (s: string) => `${uid()}-${s}`
	const headingId = createUniqueId()
	const [expanded, setExpanded] = createSignal(!props.field.saved || !!props.readOnly)
	const isText = () => def().kind === 'text' || def().kind === 'longtext'
	const [more, setMore] = createSignal(
		!!props.readOnly || !!def().help || any().maxLength !== undefined,
	)
	createEffect(() => {
		if (props.errors?.length) {
			setExpanded(true)
			setMore(true)
		}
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
								label={m.types_field_warranty()}
								checked={d.warranty === true}
								onChange={(on: boolean) => patch({ warranty: on || undefined })}
							/>
							<p class="fine-print">
								{m.types_field_warranty_hint({
									days: String(WARRANTY_NOTICE_DAYS),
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
			case 'size':
				return (
					<fieldset class="stack gap-1">
						<legend class="label-text">{m.types_field_systems()}</legend>
						<For each={[...SIZE_SYSTEMS]}>
							{(s: SizeSystem) => (
								<Checkbox
									class="control-row"
									label={sizeSystemLabel(s)}
									checked={d.systems.includes(s)}
									onChange={(on: boolean) =>
										patch({
											systems: on
												? SIZE_SYSTEMS.filter(
														(x) => x === s || d.systems.includes(x),
													)
												: d.systems.filter((x) => x !== s),
										})
									}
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
						</span>
						<Show when={!expanded()}>
							<span class="hint">
								{fieldKindLabel(def().kind)}
								{def().required && <> · {m.types_field_required()}</>}
							</span>
						</Show>
					</button>
				</h3>
				<Show when={!props.readOnly && !(props.isFirst && props.isLast)}>
					<div class="row gap-1">
						<Button
							id={id('up')}
							variant="ghost"
							size="icon"
							aria-label={m.types_move_up({ label: def().label })}
							disabled={props.isFirst}
							onClick={() => props.onMove(-1)}
						>
							<Icon name="arrow-up" size={16} />
						</Button>
						<Button
							id={id('down')}
							variant="ghost"
							size="icon"
							aria-label={m.types_move_down({ label: def().label })}
							disabled={props.isLast}
							onClick={() => props.onMove(1)}
						>
							<Icon name="arrow-down" size={16} />
						</Button>
					</div>
				</Show>
			</div>
			<Show when={expanded()}>
				<div class="field-columns">
					<div class="stack gap-1">
						<Label for={id('label')}>{m.types_field_label()}</Label>
						<Input
							id={id('label')}
							value={def().label}
							onInput={(e) => props.onLabel(e.currentTarget.value)}
						/>
					</div>
					<div class="stack gap-1">
						<Label for={id('kind')}>{m.types_field_kind()}</Label>
						<Combobox
							id={id('kind')}
							class="field-kind"
							previewAtCursor
							describedBy={id('kind-hint')}
							value={def().kind}
							options={FIELD_KINDS.map((k) => ({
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
				<Show when={def().kind !== 'boolean'}>
					<div class="cluster field-flags">
						<Checkbox
							class="control-row"
							label={m.types_field_required()}
							checked={def().required === true}
							onChange={(on: boolean) => patch({ required: on || undefined })}
						/>
						<Show when={MULTIPLE_KINDS.includes(def().kind)}>
							<Checkbox
								class="control-row"
								label={m.types_field_multiple()}
								checked={any().multiple === true}
								onChange={(on: boolean) => patch({ multiple: on || undefined })}
							/>
						</Show>
					</div>
				</Show>
				<div class="field-footer split">
					<button
						type="button"
						class="row type-key-toggle focus-ring"
						aria-expanded={more()}
						onClick={() => setMore(!more())}
					>
						<Icon name="chevron-right" size={14} class="type-chevron" />
						{m.types_field_more()}
					</button>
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
				<Show when={more()}>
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
					<Show
						when={!props.field.saved}
						fallback={
							<p class="hint">
								{m.types_field_key()} · <code>{def().key}</code>
							</p>
						}
					>
						<div class="stack gap-1">
							<Label for={id('key')}>{m.types_field_key()}</Label>
							<Input
								id={id('key')}
								value={def().key}
								autocapitalize="none"
								spellcheck={false}
								onInput={(e) => props.onKey(e.currentTarget.value)}
							/>
						</div>
					</Show>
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
				<>
					<Button variant="outline" onClick={props.onCancel}>
						{m.common_cancel()}
					</Button>
					<Button variant="destructive" disabled={props.busy} onClick={props.onConfirm}>
						{m.types_migration_confirm()}
					</Button>
				</>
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
												key: k.key,
											})
										: m.types_migration_lose_other({
												count: String(k.removed),
												label: k.label,
												key: k.key,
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
