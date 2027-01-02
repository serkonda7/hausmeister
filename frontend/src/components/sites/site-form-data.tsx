// The lists of two-part rows of a site: building data (label/value) and usage
// history (date/text).
import { m } from 'shared/src/paraglide/messages'
import {
	SITE_EVENT_DATE_MAX,
	SITE_EVENT_TEXT_MAX,
	SITE_FACT_LABEL_MAX,
	SITE_FACT_VALUE_MAX,
	SITE_FACTS_MAX,
	SITE_TIMELINE_MAX,
	type SiteEvent,
	type SiteFact,
} from 'shared/src/sites/constants'
import { Index, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Textarea } from '~/components/ui/textarea'
import { cn } from '~/lib/cn'
import { siteDataLabels } from '~/lib/sites/labels'

type Numbered = (p: { number: number }) => string
type Part<K extends string> = {
	key: K
	placeholder: string
	/** Accessible name of the input in row `number`. */
	name: Numbered
	/** Error when only the other part is filled. */
	missing: string
	maxLength: number
}
type FieldProps<K extends string> = {
	rows: readonly Record<K, string>[]
	onChange: (rows: Record<K, string>[]) => void
	/** Row index -> the empty part of a half-filled row. */
	errors?: ReadonlyMap<number, K>
	disabled?: boolean
}

export function SiteDataField(props: FieldProps<keyof SiteFact>) {
	return (
		<RowsField
			{...props}
			id="site-data"
			title={m.siteform_data()}
			first={{
				key: 'label',
				placeholder: m.siteform_data_label(),
				name: m.siteform_data_label_of,
				missing: m.siteform_data_label_missing(),
				maxLength: SITE_FACT_LABEL_MAX,
			}}
			second={{
				key: 'value',
				placeholder: m.siteform_data_value(),
				name: m.siteform_data_value_of,
				missing: m.siteform_data_value_missing(),
				maxLength: SITE_FACT_VALUE_MAX,
			}}
			suggestions={siteDataLabels()}
			max={SITE_FACTS_MAX}
			add={m.siteform_data_add()}
			up={m.siteform_data_up}
			remove={m.siteform_data_remove}
		/>
	)
}

export function SiteTimelineField(props: FieldProps<keyof SiteEvent>) {
	return (
		<RowsField
			{...props}
			id="site-timeline"
			title={m.site_timeline()}
			hint={m.siteform_timeline_hint()}
			first={{
				key: 'date',
				placeholder: m.siteform_timeline_date(),
				name: m.siteform_timeline_date_of,
				missing: m.siteform_timeline_date_missing(),
				maxLength: SITE_EVENT_DATE_MAX,
			}}
			second={{
				key: 'text',
				placeholder: m.siteform_timeline_text(),
				name: m.siteform_timeline_text_of,
				missing: m.siteform_timeline_text_missing(),
				maxLength: SITE_EVENT_TEXT_MAX,
			}}
			long
			max={SITE_TIMELINE_MAX}
			add={m.siteform_timeline_add()}
			up={m.siteform_timeline_up}
			remove={m.siteform_timeline_remove}
		/>
	)
}

function RowsField<K extends string>(
	props: FieldProps<K> & {
		id: string
		title: string
		hint?: string
		first: Part<K>
		second: Part<K>
		/** The second part is a text of several lines. */
		long?: boolean
		/** For the first part. */
		suggestions?: string[]
		max: number
		add: string
		up: Numbered
		remove: Numbered
	},
) {
	let add!: HTMLButtonElement
	const inputId = (index: number, part: Part<K>) => `${props.id}-${index}-${part.key}`
	const focusRow = (index: number) =>
		queueMicrotask(() => document.getElementById(inputId(index, props.first))?.focus())
	const edit = (index: number, part: Part<K>, text: string) =>
		props.onChange(props.rows.map((r, i) => (i === index ? { ...r, [part.key]: text } : r)))

	function addRow() {
		const index = props.rows.length
		const empty = { [props.first.key]: '', [props.second.key]: '' } as Record<K, string>
		props.onChange([...props.rows, empty])
		focusRow(index)
	}
	function remove(index: number) {
		props.onChange(props.rows.filter((_, i) => i !== index))
		// The next row takes its place.
		if (index < props.rows.length) focusRow(index)
		else queueMicrotask(() => add.focus())
	}
	function moveUp(index: number) {
		const rows = [...props.rows]
		rows.splice(index - 1, 2, rows[index]!, rows[index - 1]!)
		props.onChange(rows)
		focusRow(index - 1)
	}

	return (
		<div
			role="group"
			aria-labelledby={props.id}
			aria-describedby={props.hint ? `${props.id}-hint` : undefined}
			class="site-data"
		>
			<span id={props.id} class="label-text">
				{props.title}
			</span>
			<Index each={props.rows}>
				{(row, i) => {
					const attrs = (part: Part<K>) => ({
						id: inputId(i, part),
						'aria-label': part.name({ number: i + 1 }),
						'aria-invalid': props.errors?.get(i) === part.key ? true : undefined,
						'aria-describedby': props.errors?.has(i)
							? `${props.id}-${i}-error`
							: undefined,
						placeholder: part.placeholder,
						maxLength: part.maxLength,
						autocomplete: 'off',
						disabled: props.disabled,
						value: row()[part.key],
					})
					return (
						<div class={cn('site-data-row', props.long && 'site-data-row-long')}>
							<Show
								when={props.suggestions}
								fallback={
									<Input
										{...attrs(props.first)}
										onInput={(e) => edit(i, props.first, e.currentTarget.value)}
									/>
								}
							>
								{(labels) => (
									<Combobox
										freeText
										id={inputId(i, props.first)}
										ariaLabel={props.first.name({ number: i + 1 })}
										invalid={props.errors?.get(i) === props.first.key}
										describedBy={
											props.errors?.has(i)
												? `${props.id}-${i}-error`
												: undefined
										}
										placeholder={props.first.placeholder}
										maxLength={props.first.maxLength}
										disabled={props.disabled}
										options={labels().map((label) => ({ value: label, label }))}
										value={row()[props.first.key]}
										onChange={(text) => edit(i, props.first, text)}
									/>
								)}
							</Show>
							<Show
								when={props.long}
								fallback={
									<Input
										{...attrs(props.second)}
										onInput={(e) =>
											edit(i, props.second, e.currentTarget.value)
										}
									/>
								}
							>
								<Textarea
									{...attrs(props.second)}
									rows={2}
									onInput={(e) => edit(i, props.second, e.currentTarget.value)}
								/>
							</Show>
							<Button
								variant="ghost"
								size="icon"
								aria-label={props.up({ number: i + 1 })}
								title={props.up({ number: i + 1 })}
								disabled={props.disabled || i === 0}
								onClick={() => moveUp(i)}
							>
								<Icon name="arrow-up" size={16} />
							</Button>
							<Button
								variant="ghost"
								size="icon"
								aria-label={props.remove({ number: i + 1 })}
								title={props.remove({ number: i + 1 })}
								disabled={props.disabled}
								onClick={() => remove(i)}
							>
								<Icon name="x" size={16} />
							</Button>
							<Show when={props.errors?.get(i)}>
								{(part) => (
									<p id={`${props.id}-${i}-error`} class="error-text medium">
										{part() === props.first.key
											? props.first.missing
											: props.second.missing}
									</p>
								)}
							</Show>
						</div>
					)
				}}
			</Index>
			<Show when={props.hint}>
				<p id={`${props.id}-hint`} class="hint">
					{props.hint}
				</p>
			</Show>
			<Button
				ref={add}
				variant="outline"
				class="self-start"
				disabled={props.disabled || props.rows.length >= props.max}
				onClick={addRow}
			>
				<Icon name="plus" size={16} />
				{props.add}
			</Button>
		</div>
	)
}
