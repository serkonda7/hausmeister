// One input per field kind. Inputs emit values in the stored shape (see
// packages/shared/src/item-types/fields.ts); text that isn't a valid number is passed on as
// the raw string so the schema reports a German error instead of losing input.

import { useRouteContext } from '@tanstack/solid-router'
import { parseDecimalDe } from 'shared/src/format'
import {
	type FieldDefinition,
	type FieldOf,
	isMultiple,
	type Rating,
	RATING_COMMENT_MAX,
	ratingsOf,
	withRating,
} from 'shared/src/item-types/fields'
import { m } from 'shared/src/paraglide/messages'
import {
	createEffect,
	createSignal,
	For,
	type JSX,
	Match,
	Show,
	splitProps,
	Switch,
} from 'solid-js'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { Combobox, MultiCombobox } from '~/components/ui/combobox'
import { Icon, iconOf } from '~/components/ui/icons'
import { inputClass } from '~/components/ui/input'
import { Textarea } from '~/components/ui/textarea'
import { cn } from '~/lib/cn'
import { ItemPicker, type ItemSearchFn, searchVisibleItems, UserPicker } from './pickers'

export type FieldInputProps = {
	suggestions?: string[]
	field: FieldDefinition
	id: string
	value: unknown
	onChange: (v: unknown) => void
	onBlur: () => void
	invalid: boolean
	describedBy?: string
	disabled?: boolean
	searchItems?: ItemSearchFn
	itemName?: (id: string) => string | undefined
}

/** Kinds rendered as a group (fieldset + legend) instead of label + single control. */
export function isGroupInput(f: FieldDefinition): boolean {
	return (
		f.kind === 'rating' ||
		f.kind === 'measure' ||
		(isMultiple(f) && (f.kind === 'text' || f.kind === 'url'))
	)
}

const numberText = (v: unknown) =>
	typeof v === 'number' ? String(v).replace('.', ',') : typeof v === 'string' ? v : ''

/** Text box for numbers in German notation ("1,5"); keeps what the user typed. */
function NumberInput(props: {
	id: string
	value: unknown
	onChange: (v: unknown) => void
	onBlur: () => void
	integer?: boolean
	invalid: boolean
	describedBy?: string
	disabled?: boolean
	class?: string
	ariaLabel?: string
}) {
	const [text, setText] = createSignal(numberText(props.value))
	createEffect(() => {
		const v = props.value
		const parsed = parseDecimalDe(text())
		if (v === undefined ? text().trim() !== '' : parsed !== v && text() !== v)
			setText(numberText(v))
	})
	return (
		<input
			id={props.id}
			type="text"
			inputmode={props.integer ? 'numeric' : 'decimal'}
			autocomplete="off"
			class={cn(inputClass, props.class)}
			aria-label={props.ariaLabel}
			aria-describedby={props.describedBy}
			aria-invalid={props.invalid || undefined}
			disabled={props.disabled}
			value={text()}
			onInput={(e) => {
				const t = e.currentTarget.value
				setText(t)
				if (t.trim() === '') return props.onChange(undefined)
				const n = parseDecimalDe(t)
				props.onChange(n === null ? t : n)
			}}
			onBlur={() => props.onBlur()}
		/>
	)
}

function TextList(props: FieldInputProps & { type: 'text' | 'url' }) {
	const field = (): FieldDefinition => props.field
	const list = () => {
		const v = Array.isArray(props.value) ? (props.value as unknown[]).map(String) : []
		return v.length ? v : ['']
	}
	const set = (i: number, s: string) => {
		const next = [...list()]
		next[i] = s
		props.onChange(next)
	}
	return (
		<div class="stack">
			<For each={list()}>
				{(v, i) => (
					<div class="row">
						<input
							id={i() === 0 ? props.id : `${props.id}-${i()}`}
							type={props.type}
							class={inputClass}
							aria-label={`${field().label} ${i() + 1}`}
							aria-describedby={props.describedBy}
							aria-invalid={props.invalid || undefined}
							disabled={props.disabled}
							value={v}
							onInput={(e) => set(i(), e.currentTarget.value)}
							onBlur={() => props.onBlur()}
						/>
						<Show when={list().length > 1}>
							<Button
								variant="ghost"
								size="icon"
								aria-label={m.field_remove_value({ n: String(i() + 1) })}
								disabled={props.disabled}
								onClick={() => props.onChange(list().filter((_, j) => j !== i()))}
							>
								<Icon name="x" size={16} />
							</Button>
						</Show>
					</div>
				)}
			</For>
			<div>
				<Button
					variant="outline"
					size="sm"
					disabled={props.disabled}
					onClick={() => props.onChange([...list(), ''])}
				>
					<Icon name="plus" size={16} /> {m.field_add_value()}
				</Button>
			</div>
		</div>
	)
}

function OptionSelect(props: {
	id: string
	options: readonly { value: string; label: string }[]
	value: string
	onChange: (v: string | undefined) => void
	onBlur: () => void
	invalid?: boolean
	describedBy?: string
	disabled?: boolean
	ariaLabel?: string
	placeholder?: boolean
	class?: string
}) {
	// A stored value the definition no longer lists stays visible and selectable.
	const options = () =>
		props.value && !props.options.some((o) => o.value === props.value)
			? [{ value: props.value, label: props.value }, ...props.options]
			: [...props.options]
	return (
		<Combobox
			id={props.id}
			class={props.class}
			ariaLabel={props.ariaLabel}
			describedBy={props.describedBy}
			invalid={props.invalid}
			disabled={props.disabled}
			options={options()}
			emptyLabel={props.placeholder !== false ? m.field_select_placeholder() : undefined}
			value={props.value}
			onChange={(v) => props.onChange(v || undefined)}
			onBlur={props.onBlur}
		/>
	)
}

function MeasureInput(props: FieldInputProps & { field: FieldOf<'measure'> }) {
	const field = (): FieldOf<'measure'> => props.field
	const cur = () => (props.value ?? {}) as { value?: unknown; unit?: string }
	const unit = () => cur().unit ?? props.field.units[0]
	const emit = (value: unknown, u: string | undefined) =>
		props.onChange(value === undefined ? undefined : { value, unit: u })
	return (
		<div class="row">
			<NumberInput
				id={props.id}
				value={cur().value}
				onChange={(v) => emit(v, unit())}
				onBlur={props.onBlur}
				invalid={props.invalid}
				describedBy={props.describedBy}
				disabled={props.disabled}
				ariaLabel={field().label}
				class="grow"
			/>
			<Show
				when={props.field.units.length > 1}
				fallback={<span class="unit-suffix">{unit()}</span>}
			>
				<OptionSelect
					id={`${props.id}-unit`}
					ariaLabel={m.field_unit()}
					class="unit-select"
					placeholder={false}
					options={props.field.units.map((u) => ({ value: u, label: u }))}
					value={unit() ?? ''}
					onChange={(u) => emit(cur().value, u)}
					onBlur={props.onBlur}
					disabled={props.disabled}
				/>
			</Show>
		</div>
	)
}

function SuggestedText(props: FieldInputProps) {
	const selected = () => (Array.isArray(props.value) ? (props.value as string[]) : [])
	const [common] = splitProps(props, ['id', 'disabled', 'invalid', 'describedBy', 'onBlur'])
	const options = (values: string[]) => values.map((value) => ({ value, label: value }))
	if (isMultiple(props.field)) {
		return (
			<MultiCombobox
				{...common}
				sortable
				values={selected()}
				options={options([...new Set([...(props.suggestions ?? []), ...selected()])])}
				onChange={(next) => props.onChange(next.length ? next : undefined)}
				onAdd={(name) => {
					if (
						name &&
						!selected().some(
							(v) => v.toLocaleLowerCase('de') === name.toLocaleLowerCase('de'),
						)
					)
						props.onChange([...selected(), name])
				}}
			/>
		)
	}
	return (
		<Combobox
			{...common}
			freeText
			options={options(props.suggestions ?? [])}
			value={typeof props.value === 'string' ? props.value : ''}
			onChange={props.onChange}
		/>
	)
}

/** The control(s) for one field, without label and error text (see AttributeFields). */
export function FieldInput(props: FieldInputProps): JSX.Element {
	const common = () => ({
		id: props.id,
		'aria-describedby': props.describedBy,
		'aria-invalid': props.invalid || undefined,
		disabled: props.disabled,
		onBlur: () => props.onBlur(),
	})
	const str = () => (typeof props.value === 'string' ? props.value : '')
	const f: FieldDefinition = props.field
	return (
		<Switch>
			<Match when={props.suggestions}>
				<SuggestedText {...props} />
			</Match>
			<Match when={f.kind === 'text' && isMultiple(f)}>
				<TextList {...props} type="text" />
			</Match>
			<Match when={f.kind === 'url' && isMultiple(f)}>
				<TextList {...props} type="url" />
			</Match>
			<Match when={f.kind === 'text' || f.kind === 'isbn' || f.kind === 'url'}>
				<input
					{...common()}
					type={f.kind === 'url' ? 'url' : 'text'}
					inputmode={f.kind === 'isbn' ? 'numeric' : undefined}
					autocapitalize={f.kind === 'text' ? undefined : 'none'}
					class={inputClass}
					value={str()}
					onInput={(e) => props.onChange(e.currentTarget.value)}
				/>
			</Match>
			<Match when={f.kind === 'longtext'}>
				<Textarea
					{...common()}
					value={str()}
					onInput={(e) => props.onChange(e.currentTarget.value)}
				/>
			</Match>
			<Match when={f.kind === 'rating'}>
				<RatingInput {...props} />
			</Match>
			<Match when={f.kind === 'integer' || f.kind === 'decimal'}>
				<div class="row">
					<NumberInput
						id={props.id}
						value={props.value}
						onChange={props.onChange}
						onBlur={props.onBlur}
						integer={f.kind === 'integer'}
						invalid={props.invalid}
						describedBy={props.describedBy}
						disabled={props.disabled}
					/>
					<Show when={(f as FieldOf<'decimal'>).unit}>
						<span class="muted">{(f as FieldOf<'decimal'>).unit}</span>
					</Show>
				</div>
			</Match>
			<Match when={f.kind === 'measure'}>
				<MeasureInput {...props} field={f as FieldOf<'measure'>} />
			</Match>
			<Match when={f.kind === 'boolean'}>
				<Checkbox
					id={props.id}
					class="control-row"
					label={f.label}
					disabled={props.disabled}
					checked={props.value === true}
					onChange={(on: boolean) => {
						props.onChange(on)
						props.onBlur()
					}}
					aria-describedby={props.describedBy}
				/>
			</Match>
			<Match when={f.kind === 'date'}>
				<input
					{...common()}
					type="date"
					class={inputClass}
					min={(f as FieldOf<'date'>).min}
					max={(f as FieldOf<'date'>).max}
					value={str()}
					onInput={(e) => props.onChange(e.currentTarget.value || undefined)}
				/>
			</Match>
			<Match when={f.kind === 'select'}>
				<OptionSelect
					id={props.id}
					options={(f as FieldOf<'select'>).options.map((o) => ({ value: o, label: o }))}
					value={str()}
					onChange={props.onChange}
					onBlur={props.onBlur}
					invalid={props.invalid}
					describedBy={props.describedBy}
					disabled={props.disabled}
				/>
			</Match>
			<Match when={f.kind === 'multiselect'}>
				<MultiCombobox
					id={props.id}
					describedBy={props.describedBy}
					invalid={props.invalid}
					disabled={props.disabled}
					options={(f as FieldOf<'multiselect'>).options.map((o) => ({
						value: o,
						label: o,
					}))}
					values={Array.isArray(props.value) ? (props.value as string[]) : []}
					onChange={(next) => props.onChange(next.length ? next : undefined)}
					onBlur={props.onBlur}
				/>
			</Match>
			<Match when={f.kind === 'user'}>
				<UserPicker
					id={props.id}
					label={f.label}
					multiple={isMultiple(f)}
					value={props.value}
					onChange={props.onChange}
					onBlur={props.onBlur}
					invalid={props.invalid}
					describedBy={props.describedBy}
					disabled={props.disabled}
				/>
			</Match>
			<Match when={f.kind === 'item'}>
				<ItemPicker
					id={props.id}
					label={f.label}
					multiple={isMultiple(f)}
					value={props.value}
					onChange={props.onChange}
					onBlur={props.onBlur}
					invalid={props.invalid}
					describedBy={props.describedBy}
					disabled={props.disabled}
					search={props.searchItems ?? searchVisibleItems}
					itemName={props.itemName}
				/>
			</Match>
		</Switch>
	)
}

const Star = iconOf('star')
const StarFilled = iconOf('star-filled')
const StarOff = iconOf('star-off')

export function RatingInput(
	props: Pick<FieldInputProps, 'id' | 'value' | 'onChange' | 'onBlur' | 'invalid' | 'disabled'>,
) {
	const context = useRouteContext({ from: '/_authed' })
	const userId = () => context().user.id
	const scoreLabel = (score: number) =>
		score === 0 ? m.field_rating_zero() : m.field_rating_value({ count: score })
	const ratings = () => ratingsOf(props.value)
	const mine = () => ratings().find((r) => r.userId === userId())
	function update(next?: Omit<Rating, 'userId'>) {
		props.onChange(withRating(props.value, userId(), next))
	}
	return (
		<>
			<div class="rating-input">
				<div class="rating-choices">
					<For each={[0, 1, 2, 3, 4, 5]}>
						{(score) => (
							<label classList={{ 'rating-zero': score === 0 }}>
								<input
									disabled={props.disabled}
									onBlur={props.onBlur}
									aria-invalid={props.invalid || undefined}
									id={`${props.id}-${score}`}
									class="sr-only"
									type="radio"
									name={props.id}
									value={score}
									checked={mine()?.score === score}
									aria-label={scoreLabel(score)}
									onChange={() => update({ ...mine(), score })}
								/>
								<span aria-hidden="true" classList={{ 'rating-stars': score > 0 }}>
									{score === 0 ? (
										<StarOff size={21} />
									) : (mine()?.score ?? 0) >= score ? (
										<StarFilled size={22} />
									) : (
										<Star size={22} />
									)}
								</span>
							</label>
						)}
					</For>
				</div>
				<Button
					variant="ghost"
					size="sm"
					disabled={props.disabled || !mine()}
					onClick={() => update()}
				>
					{m.field_rating_clear()}
				</Button>
			</div>
			<Show when={mine()}>
				{(rating) => (
					<>
						<label class="rating-label label-text" for={props.id + '-date'}>
							{m.field_kind_date()}
						</label>
						<input
							class={inputClass}
							id={props.id + '-date'}
							type="date"
							disabled={props.disabled}
							value={rating().date ?? ''}
							onBlur={props.onBlur}
							onInput={(e) => update({ ...rating(), date: e.currentTarget.value })}
						/>
						<label class="rating-label label-text" for={props.id + '-comment'}>
							{m.field_rating_comment()}
						</label>
						<Textarea
							id={props.id + '-comment'}
							rows={2}
							maxlength={RATING_COMMENT_MAX}
							disabled={props.disabled}
							value={rating().comment ?? ''}
							onBlur={props.onBlur}
							onInput={(e) => update({ ...rating(), comment: e.currentTarget.value })}
						/>
					</>
				)}
			</Show>
		</>
	)
}
