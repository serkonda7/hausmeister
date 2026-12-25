// The building data of a site: free label/value rows.
import { m } from 'shared/src/paraglide/messages'
import {
	SITE_FACT_LABEL_MAX,
	SITE_FACT_VALUE_MAX,
	SITE_FACTS_MAX,
	type SiteFact,
} from 'shared/src/sites/constants'
import { For, Index, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { siteDataLabels } from '~/lib/sites/labels'

export function SiteDataField(props: {
	rows: readonly SiteFact[]
	onChange: (rows: SiteFact[]) => void
	/** Row index -> the empty part of a half-filled row. */
	errors?: ReadonlyMap<number, keyof SiteFact>
	disabled?: boolean
}) {
	let add!: HTMLButtonElement
	const focus = (id: string) => queueMicrotask(() => document.getElementById(id)?.focus())
	const edit = (index: number, part: keyof SiteFact, text: string) =>
		props.onChange(props.rows.map((r, i) => (i === index ? { ...r, [part]: text } : r)))

	function addRow() {
		const index = props.rows.length
		props.onChange([...props.rows, { label: '', value: '' }])
		focus(`site-data-${index}-label`)
	}
	function remove(index: number) {
		props.onChange(props.rows.filter((_, i) => i !== index))
		// The next row takes its place.
		if (index < props.rows.length) focus(`site-data-${index}-label`)
		else queueMicrotask(() => add.focus())
	}
	function moveUp(index: number) {
		const rows = [...props.rows]
		rows.splice(index - 1, 2, rows[index]!, rows[index - 1]!)
		props.onChange(rows)
		focus(`site-data-${index - 1}-label`)
	}

	return (
		<div role="group" aria-labelledby="site-data" class="site-data">
			<span id="site-data" class="label-text">
				{m.siteform_data()}
			</span>
			<Index each={props.rows}>
				{(row, i) => {
					const input = (part: keyof SiteFact, label: string, maxLength: number) => (
						<Input
							id={`site-data-${i}-${part}`}
							aria-label={label}
							aria-invalid={props.errors?.get(i) === part ? true : undefined}
							aria-describedby={
								props.errors?.has(i) ? `site-data-${i}-error` : undefined
							}
							placeholder={
								part === 'label' ? m.siteform_data_label() : m.siteform_data_value()
							}
							list={part === 'label' ? 'site-data-labels' : undefined}
							maxLength={maxLength}
							autocomplete="off"
							disabled={props.disabled}
							value={row()[part]}
							onInput={(e) => edit(i, part, e.currentTarget.value)}
						/>
					)
					return (
						<div class="site-data-row">
							{input(
								'label',
								m.siteform_data_label_of({ number: i + 1 }),
								SITE_FACT_LABEL_MAX,
							)}
							{input(
								'value',
								m.siteform_data_value_of({ number: i + 1 }),
								SITE_FACT_VALUE_MAX,
							)}
							<Button
								variant="ghost"
								size="icon"
								aria-label={m.siteform_data_up({ number: i + 1 })}
								title={m.siteform_data_up({ number: i + 1 })}
								disabled={props.disabled || i === 0}
								onClick={() => moveUp(i)}
							>
								<Icon name="arrow-up" size={16} />
							</Button>
							<Button
								variant="ghost"
								size="icon"
								aria-label={m.siteform_data_remove({ number: i + 1 })}
								title={m.siteform_data_remove({ number: i + 1 })}
								disabled={props.disabled}
								onClick={() => remove(i)}
							>
								<Icon name="x" size={16} />
							</Button>
							<Show when={props.errors?.get(i)}>
								{(part) => (
									<p id={`site-data-${i}-error`} class="error-text medium">
										{part() === 'label'
											? m.siteform_data_label_missing()
											: m.siteform_data_value_missing()}
									</p>
								)}
							</Show>
						</div>
					)
				}}
			</Index>
			<datalist id="site-data-labels">
				<For each={siteDataLabels()}>{(label) => <option value={label} />}</For>
			</datalist>
			<Button
				ref={add}
				variant="outline"
				class="self-start"
				disabled={props.disabled || props.rows.length >= SITE_FACTS_MAX}
				onClick={addRow}
			>
				<Icon name="plus" size={16} />
				{m.siteform_data_add()}
			</Button>
		</div>
	)
}
