// A table's saved filters of the user: pick, save and delete them.
import { useQuery } from '@tanstack/solid-query'
import { m } from 'shared/src/paraglide/messages'
import {
	sameSavedValues,
	SAVED_FILTER_NAME_MAX,
	type SavedFilterTable,
	type SavedFilterValues,
} from 'shared/src/saved-filters'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { FormRow } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { QueryStatus } from '~/components/ui/query-status'
import { actionErrorText, runAction } from '~/lib/run-action'
import { savedFiltersQuery, useSavedFilters } from '~/lib/saved-filters'

export function SavedFilterPresets(props: {
	table: SavedFilterTable
	/** The current search text and filters. */
	values: SavedFilterValues
	/** Whether there is anything to save. */
	canSave: boolean
	/** Stored values as they would be applied now, without what is invalid. */
	normalize: (stored: SavedFilterValues) => SavedFilterValues
	/** May ask the server first; the result goes to `onApply` unless the dialog was closed. */
	prepare?: (stored: SavedFilterValues) => Promise<SavedFilterValues>
	/** `stored` is what was picked, `values` what `prepare` made of it. */
	onApply: (values: SavedFilterValues, stored: SavedFilterValues) => void
}) {
	const q = useQuery(() => savedFiltersQuery(props.table))
	// The table doesn't change while the component lives.
	const { savedFilters, onSavedFiltersChange } = useSavedFilters(props.table, q)
	const [open, setOpen] = createSignal(false)
	const [busy, setBusy] = createSignal(false)
	const [name, setName] = createSignal('')
	/** The name of the preset to delete, once confirmed. */
	const [deleting, setDeleting] = createSignal<string>()
	onCleanup(() => setOpen(false))

	const canSave = () => q.isSuccess && props.canSave
	const replaces = () => savedFilters().some((f) => f.name === name().trim())

	async function apply(stored: SavedFilterValues) {
		const { prepare } = props
		setBusy(true)
		const next = prepare ? await runAction(() => prepare(stored)) : stored
		setBusy(false)
		// Closed in the meantime: the user no longer wants it.
		if (!next || !open()) return
		setOpen(false)
		props.onApply(next, stored)
	}

	async function save(e: SubmitEvent) {
		e.preventDefault()
		const entry = { name: name().trim(), values: props.values }
		if (!entry.name || !canSave() || busy()) return
		setBusy(true)
		const others = savedFilters().filter((f) => f.name !== entry.name)
		if (await onSavedFiltersChange([...others, entry])) setName('')
		setBusy(false)
	}

	return (
		<>
			<Button
				variant="outline"
				size="icon"
				aria-haspopup="dialog"
				aria-label={m.filter_table_saved()}
				title={m.filter_table_saved()}
				onClick={() => setOpen(true)}
			>
				<Icon name="bookmark" size={18} />
			</Button>
			<Modal open={open()} onClose={() => setOpen(false)} title={m.filter_table_saved()}>
				<div class="stack gap-4">
					<QueryStatus
						pending={q.isPending}
						error={q.isError ? actionErrorText(q.error) : undefined}
						empty={savedFilters().length ? undefined : m.items_presets_empty()}
					/>
					<Show when={savedFilters().length}>
						<ul class="stack gap-1">
							<For each={savedFilters()}>
								{(preset, i) => {
									const applied = () =>
										sameSavedValues(
											props.normalize(preset.values),
											props.values,
										)
									return (
										<li class="row">
											<Button
												variant={applied() ? 'secondary' : 'ghost'}
												class="grow"
												aria-current={applied() ? 'true' : undefined}
												// Not the name field: phones would open the keyboard.
												autofocus={i() === 0}
												title={preset.name}
												disabled={busy()}
												onClick={() => void apply(preset.values)}
											>
												<span class="truncate">{preset.name}</span>
												<Show when={applied()}>
													<Icon name="check" size={16} />
												</Show>
											</Button>
											<Button
												variant="ghost"
												size="icon"
												aria-label={m.items_presets_delete({
													name: preset.name,
												})}
												title={m.filter_table_saved_delete()}
												disabled={busy()}
												onClick={() => setDeleting(preset.name)}
											>
												<Icon name="trash" size={16} />
											</Button>
										</li>
									)
								}}
							</For>
						</ul>
					</Show>
					<form class="stack gap-3 inline-fields" onSubmit={save}>
						<FormRow
							id="filter-preset-name"
							label={m.filter_table_save_name()}
							hint={
								!canSave()
									? m.items_presets_save_inactive()
									: replaces()
										? m.items_presets_replace_hint()
										: m.items_presets_save_hint()
							}
						>
							{(a) => (
								<Input
									{...a}
									value={name()}
									maxlength={SAVED_FILTER_NAME_MAX}
									autocomplete="off"
									disabled={!canSave()}
									onInput={(e) => setName(e.currentTarget.value)}
								/>
							)}
						</FormRow>
						<Button
							type="submit"
							class="push-right"
							disabled={!canSave() || !name().trim() || busy()}
						>
							{m.common_save()}
						</Button>
					</form>
				</div>
			</Modal>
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
		</>
	)
}
