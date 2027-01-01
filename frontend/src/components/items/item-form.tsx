// Inputs for an item's base fields (bound to a Solid store of ItemBaseValues)
// and helpers to put server-side attribute errors next to their fields.
// Used by /items/new and /items/$itemId/edit together with <AttributeFields>.

import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'
import type { AttributesFormLike } from '~/components/item-types/attribute-fields'
import { FormRow } from '~/components/ui/form-row'
import { Input } from '~/components/ui/input'
import { Textarea } from '~/components/ui/textarea'
import type { BaseErrors, ItemBaseValues } from '~/lib/items/form'
import { TagInput } from './tag-input'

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
				<Input
					{...a}
					name="name"
					maxLength={200}
					autocomplete="off"
					enterkeyhint="done"
					autofocus={props.autofocus}
					value={props.value}
					disabled={props.disabled}
					onInput={(e) => props.onInput(e.currentTarget.value)}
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
		value: props.values[k],
		disabled: props.disabled,
		onInput: (e: InputEvent & { currentTarget: HTMLInputElement }) =>
			props.set(k, e.currentTarget.value),
	})
	return { id, text }
}

export function ItemBaseFields(
	props: BaseFieldProps & {
		stock: boolean
		/** Split stock: quantity and minimum belong to the portions; only the unit stays. */
		split?: boolean
	},
) {
	const { id, text } = baseInputs(props)
	return (
		<div class="stack gap-4">
			<FormRow id={id('description')} label={m.item_field_description()}>
				{(a) => (
					<Textarea
						{...a}
						maxLength={5000}
						value={props.values.description}
						disabled={props.disabled}
						onInput={(e) => props.set('description', e.currentTarget.value)}
					/>
				)}
			</FormRow>
			<Show when={props.stock}>
				<div class="stack">
					<div class="grid-2 columns-3 gap-4">
						<Show when={!props.split}>
							<FormRow
								id={id('quantity')}
								label={m.item_field_quantity()}
								error={props.errors.quantity}
							>
								{(a) => (
									<Input
										{...text('quantity')}
										inputmode="decimal"
										autocomplete="off"
										{...a}
									/>
								)}
							</FormRow>
						</Show>
						<FormRow
							id={id('unit')}
							label={m.item_field_unit()}
							hint={m.item_unit_hint()}
						>
							{(a) => (
								<Input {...text('unit')} maxLength={20} autocomplete="off" {...a} />
							)}
						</FormRow>
						<Show when={!props.split}>
							<FormRow
								id={id('minQuantity')}
								label={m.item_field_min_quantity()}
								error={props.errors.minQuantity}
							>
								{(a) => (
									<Input
										{...text('minQuantity')}
										inputmode="decimal"
										autocomplete="off"
										{...a}
									/>
								)}
							</FormRow>
						</Show>
					</div>
					<Show when={props.split}>
						<p class="hint">{m.item_split_fields_hint()}</p>
					</Show>
				</div>
			</Show>
			<FormRow id={id('condition')} label={m.item_field_condition()}>
				{(a) => <Input {...text('condition')} maxLength={200} {...a} />}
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
				{(a) => <Input {...text('acquiredFrom')} maxLength={200} {...a} />}
			</FormRow>
			<div class="columns">
				<FormRow
					id={id('acquiredOn')}
					label={m.item_field_acquired_on()}
					error={props.errors.acquiredOn}
				>
					{(a) => <Input {...text('acquiredOn')} type="date" {...a} />}
				</FormRow>

				<FormRow
					id={id('price')}
					label={m.item_field_price_eur()}
					error={props.errors.price}
				>
					{(a) => (
						<Input {...text('price')} inputmode="decimal" autocomplete="off" {...a} />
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
