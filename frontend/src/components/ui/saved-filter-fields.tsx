// The user's saved filters around the fields of a filter dialog: pick one above the
// fields, save them below. Render it inside the dialog, so closing drops what was typed.
import { useQuery } from '@tanstack/solid-query'
import { m } from 'shared/src/paraglide/messages'
import {
	sameSavedValues,
	SAVED_FILTER_NAME_MAX,
	type SavedFilterTable,
	type SavedFilterValues,
} from 'shared/src/saved-filters'
import { createMemo, createSignal, type JSX, Show } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { actionErrorText } from '~/lib/run-action'
import { savedFiltersQuery, useSavedFilters } from '~/lib/saved-filters'

export function SavedFilterFields(props: {
	table: SavedFilterTable
	/** The fields get the ids `<idPrefix>-saved` and `<idPrefix>-save`. */
	idPrefix: string
	/** The filters in effect. */
	values: SavedFilterValues
	/** Something is searched or filtered, so there is something to save. */
	narrowed: boolean
	/** Stored values without what is invalid by now. */
	normalize: (values: SavedFilterValues) => SavedFilterValues
	/** Applies stored values. Returns what it applied, or undefined if it didn't. */
	onApply: (
		values: SavedFilterValues,
	) => SavedFilterValues | undefined | Promise<SavedFilterValues | undefined>
	children: JSX.Element
}) {
	const q = useQuery(() => savedFiltersQuery(props.table))
	const { savedFilters, onSavedFiltersChange } = useSavedFilters(props.table, q)
	const [busy, setBusy] = createSignal(false)
	const [name, setName] = createSignal('')
	/** The filter picked last and what it applied, which may be less than it stores. */
	const [picked, setPicked] = createSignal<{ name: string; values: SavedFilterValues }>()
	/** The name of the filter to delete, once confirmed. */
	const [deleting, setDeleting] = createSignal<string>()

	/** The saved filters that store exactly what is in effect. */
	const matching = createMemo(() =>
		savedFilters()
			.filter((f) => sameSavedValues(props.normalize(f.values), props.values))
			.map((f) => f.name),
	)
	/** The saved filter that is in effect. */
	const applied = createMemo(() => {
		const last = picked()
		return last &&
			savedFilters().some((f) => f.name === last.name) &&
			sameSavedValues(last.values, props.values)
			? last.name
			: matching()[0]
	})
	const canSave = () => q.isSuccess && props.narrowed
	const replaces = () => savedFilters().some((f) => f.name === name().trim())

	async function apply(next: string) {
		const filter = savedFilters().find((f) => f.name === next)
		if (!filter) return
		// Saving after a change replaces it, unless another name is entered.
		setName(filter.name)
		const values = await props.onApply(filter.values)
		if (values) setPicked({ name: filter.name, values })
	}

	async function save(e: SubmitEvent) {
		e.preventDefault()
		const entry = { name: name().trim(), values: props.values }
		if (!entry.name || !canSave() || busy()) return
		setBusy(true)
		if (
			await onSavedFiltersChange([
				...savedFilters().filter((f) => f.name !== entry.name),
				entry,
			])
		)
			setPicked(entry)
		setBusy(false)
	}

	return (
		<div class="stack gap-3 inline-fields">
			<Show when={q.isError}>
				<p role="alert" class="error-text">
					{actionErrorText(q.error)}
				</p>
			</Show>
			<Show when={savedFilters().length}>
				<FormRow id={`${props.idPrefix}-saved`} label={m.filter_table_saved()}>
					{(a) => (
						<div class="row">
							<div class="grow">
								<Combobox
									id={a.id}
									placeholder={m.filter_table_saved_pick()}
									options={savedFilters().map((f) => ({
										value: f.name,
										label: f.name,
									}))}
									value={applied() ?? ''}
									onChange={(next) => void apply(next)}
								/>
							</div>
							<Show when={applied()}>
								{(current) => (
									<Button
										variant="ghost"
										size="icon"
										aria-label={m.items_presets_delete({ name: current() })}
										title={m.filter_table_saved_delete()}
										disabled={busy()}
										onClick={() => setDeleting(current())}
									>
										<Icon name="trash" size={16} />
									</Button>
								)}
							</Show>
						</div>
					)}
				</FormRow>
			</Show>
			{props.children}
			<form onSubmit={save}>
				<FormRow
					id={`${props.idPrefix}-save`}
					label={m.filter_table_save_as()}
					hint={
						!canSave()
							? m.items_presets_save_inactive()
							: replaces()
								? m.items_presets_replace_hint()
								: m.items_presets_save_hint()
					}
				>
					{(a) => (
						<div class="row">
							<Input
								{...a}
								class="grow"
								value={name()}
								maxlength={SAVED_FILTER_NAME_MAX}
								autocomplete="off"
								disabled={!canSave()}
								onInput={(e) => setName(e.currentTarget.value)}
							/>
							<Button
								type="submit"
								variant="outline"
								size="icon"
								aria-label={m.common_save()}
								title={m.common_save()}
								disabled={
									!canSave() ||
									!name().trim() ||
									matching().includes(name().trim()) ||
									busy()
								}
							>
								<Icon name="bookmark" size={18} />
							</Button>
						</div>
					)}
				</FormRow>
			</form>
			<ConfirmDialog
				open={deleting() !== undefined}
				onClose={() => setDeleting(undefined)}
				label={m.filter_table_saved_delete()}
				question={m.filter_table_saved_delete_question({ name: deleting() ?? '' })}
				destructive
				onConfirm={() =>
					onSavedFiltersChange(savedFilters().filter((f) => f.name !== deleting()))
				}
			/>
		</div>
	)
}
