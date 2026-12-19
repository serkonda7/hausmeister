// Inputs for an item's base fields (bound to a Solid store of ItemBaseValues)
// and helpers to put server-side attribute errors next to their fields.
// Used by /items/new and /items/$itemId/edit together with <AttributeFields>.

import { m } from 'shared/src/paraglide/messages'
import { type JSX, Show, splitProps } from 'solid-js'
import type { AttributesFormLike } from '~/components/item-types/attribute-fields'
import { inputClass } from '~/components/ui/input'
import { Textarea } from '~/components/ui/textarea'
import { cn } from '~/lib/cn'
import type { BaseErrors, ItemBaseValues } from '~/lib/items/form'
import { TagInput } from './tag-input'

/** Label, control, optional hint and error, wired with aria-describedby. */
export function FormRow(props: {
	id: string
	label: string
	hint?: string
	error?: string
	required?: boolean
	class?: string
	children: (a: { describedBy?: string; invalid: boolean }) => JSX.Element
}) {
	const hintId = () => `${props.id}-hint`
	const errId = () => `${props.id}-error`
	const describedBy = () =>
		[props.hint ? hintId() : '', props.error ? errId() : ''].filter(Boolean).join(' ') ||
		undefined
	return (
		<div class={cn('stack', props.class)}>
			<label for={props.id} class="label-text">
				{props.label}
				<Show when={props.required}>
					<span aria-hidden="true" class="danger">
						{' '}
						*
					</span>
					<span class="sr-only"> ({m.field_required_mark()})</span>
				</Show>
			</label>
			{props.children({ describedBy: describedBy(), invalid: !!props.error })}
			<Show when={props.hint}>
				<p id={hintId()} class="hint">
					{props.hint}
				</p>
			</Show>
			<Show when={props.error}>
				<p id={errId()} class="error-text medium">
					{props.error}
				</p>
			</Show>
		</div>
	)
}

type TextProps = JSX.InputHTMLAttributes<HTMLInputElement> & {
	invalid?: boolean
	describedBy?: string
}
export function TextInput(props: TextProps) {
	const [local, rest] = splitProps(props, ['invalid', 'describedBy', 'class'])
	return (
		<input
			class={cn(inputClass, local.class)}
			aria-invalid={local.invalid || undefined}
			aria-describedby={local.describedBy}
			{...rest}
		/>
	)
}

export function NameField(props: {
	id: string
	value: string
	onInput: (v: string) => void
	error?: string
	disabled?: boolean
	autofocus?: boolean
}) {
	return (
		<FormRow id={props.id} label={m.item_field_name()} error={props.error} required>
			{(a) => (
				<TextInput
					id={props.id}
					name="name"
					required
					maxLength={200}
					autocomplete="off"
					enterkeyhint="done"
					autofocus={props.autofocus}
					value={props.value}
					disabled={props.disabled}
					onInput={(e) => props.onInput(e.currentTarget.value)}
					invalid={a.invalid}
					describedBy={a.describedBy}
				/>
			)}
		</FormRow>
	)
}

type BaseFieldProps = {
	idPrefix: string
	values: ItemBaseValues
	set(key: Exclude<keyof ItemBaseValues, 'tags'>, value: string): void
	set(key: 'tags', value: string[]): void
	errors: BaseErrors
	disabled?: boolean
}

function baseInputs(props: BaseFieldProps) {
	const id = (k: string) => `${props.idPrefix}-${k}`
	const text = (k: Exclude<keyof ItemBaseValues, 'tags'>) => ({
		id: id(k),
		value: props.values[k],
		disabled: props.disabled,
		onInput: (e: InputEvent & { currentTarget: HTMLInputElement }) =>
			props.set(k, e.currentTarget.value),
	})
	return { id, text }
}

export function ItemBaseFields(props: BaseFieldProps & { stock: boolean }) {
	const { id, text } = baseInputs(props)
	return (
		<div class="stack gap-4">
			<FormRow id={id('description')} label={m.item_field_description()}>
				{(a) => (
					<Textarea
						id={id('description')}
						maxLength={5000}
						value={props.values.description}
						disabled={props.disabled}
						aria-describedby={a.describedBy}
						onInput={(e) => props.set('description', e.currentTarget.value)}
					/>
				)}
			</FormRow>
			<Show when={props.stock}>
				<div class="grid-2 columns-3 gap-4">
					<FormRow
						id={id('quantity')}
						label={m.item_field_quantity()}
						error={props.errors.quantity}
					>
						{(a) => (
							<TextInput
								{...text('quantity')}
								inputmode="decimal"
								autocomplete="off"
								{...a}
							/>
						)}
					</FormRow>
					<FormRow id={id('unit')} label={m.item_field_unit()} hint={m.item_unit_hint()}>
						{(a) => (
							<TextInput {...text('unit')} maxLength={20} autocomplete="off" {...a} />
						)}
					</FormRow>
					<FormRow
						id={id('minQuantity')}
						label={m.item_field_min_quantity()}
						error={props.errors.minQuantity}
						hint={m.item_min_quantity_hint()}
					>
						{(a) => (
							<TextInput
								{...text('minQuantity')}
								inputmode="decimal"
								autocomplete="off"
								{...a}
							/>
						)}
					</FormRow>
				</div>
			</Show>
			<FormRow id={id('condition')} label={m.item_field_condition()}>
				{(a) => <TextInput {...text('condition')} maxLength={200} {...a} />}
			</FormRow>
			<div class="stack">
				<label for={id('tags')} class="label-text">
					{m.item_field_tags()}
				</label>
				<TagInput
					id={id('tags')}
					value={props.values.tags}
					onChange={(t) => props.set('tags', t)}
					disabled={props.disabled}
				/>
			</div>
		</div>
	)
}

export function AcquisitionFields(props: BaseFieldProps) {
	const { id, text } = baseInputs(props)
	return (
		<div class="stack gap-4">
			<FormRow id={id('acquiredFrom')} label={m.item_field_acquired_from()}>
				{(a) => <TextInput {...text('acquiredFrom')} maxLength={200} {...a} />}
			</FormRow>
			<div class="columns">
				<FormRow
					id={id('acquiredOn')}
					label={m.item_field_acquired_on()}
					error={props.errors.acquiredOn}
				>
					{(a) => <TextInput {...text('acquiredOn')} type="date" {...a} />}
				</FormRow>

				<FormRow
					id={id('price')}
					label={m.item_field_price_eur()}
					error={props.errors.price}
				>
					{(a) => (
						<TextInput
							{...text('price')}
							inputmode="decimal"
							autocomplete="off"
							{...a}
						/>
					)}
				</FormRow>
			</div>
		</div>
	)
}

type FormWithMeta = AttributesFormLike & {
	setFieldMeta: (name: never, updater: (meta: never) => unknown) => void
}

/**
 * Shows ATTRIBUTES_INVALID field errors from the server next to their
 * fields (as submit errors) and focuses the first one.
 */
export function applyAttributeErrors(
	form: unknown,
	errors: Record<string, string>,
	opts: { name?: string; idPrefix?: string } = {},
) {
	const f = form as FormWithMeta
	const base = opts.name ?? 'attributes'
	const keys = Object.keys(errors)
	for (const key of keys) {
		f.setFieldMeta(
			`${base}.${key}` as never,
			((meta: Record<string, unknown>) => ({
				...meta,
				isTouched: true,
				errorMap: { ...((meta?.errorMap as object) ?? {}), onSubmit: errors[key] },
			})) as never,
		)
	}
	const first = keys[0]
	if (first && typeof document !== 'undefined')
		queueMicrotask(() =>
			document.getElementById(`${opts.idPrefix ?? 'attr'}-${first}`)?.focus(),
		)
}

/** Focuses the first base field with an error. */
export function focusFirstError(idPrefix: string, errors: BaseErrors) {
	const first = Object.keys(errors)[0]
	if (first && typeof document !== 'undefined')
		queueMicrotask(() => document.getElementById(`${idPrefix}-${first}`)?.focus())
}
