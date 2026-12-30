// The user's saved filters of the items list: pick, save and delete them.
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { errorCode } from 'shared/src/error-text'
import { m } from 'shared/src/paraglide/messages'
import { SAVED_FILTER_NAME_MAX } from 'shared/src/saved-filters'
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { FormRow } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { QueryStatus } from '~/components/ui/query-status'
import { showToast } from '~/components/ui/toast'
import { itemTypeQuery } from '~/lib/item-types/queries'
import {
	dropOutdated,
	fromPresetValues,
	samePreset,
	toPresetValues,
} from '~/lib/items/filter-presets'
import { activeFilterCount, type ItemsSearch, patchSearch } from '~/lib/items/list-search'
import { actionErrorText, runAction } from '~/lib/run-action'
import { savedFiltersQuery, useSavedFilters } from '~/lib/saved-filters'

export function ItemFilterPresets(props: {
	search: ItemsSearch
	onChange: (next: ItemsSearch) => void
}) {
	const qc = useQueryClient()
	const q = useQuery(() => savedFiltersQuery('items'))
	const { savedFilters, onSavedFiltersChange } = useSavedFilters('items', q)
	const presets = createMemo(() =>
		savedFilters().map(({ name, values }) => ({ name, search: fromPresetValues(values) })),
	)
	const [open, setOpen] = createSignal(false)
	const [busy, setBusy] = createSignal(false)
	const [name, setName] = createSignal('')
	/** The name of the preset to delete, once confirmed. */
	const [deleting, setDeleting] = createSignal<string>()
	onCleanup(() => setOpen(false))

	const canSave = () => q.isSuccess && (!!props.search.q || activeFilterCount(props.search) > 0)
	const replaces = () => savedFilters().some((f) => f.name === name().trim())

	/** Without a type or fields deleted since it was saved. */
	async function current(s: ItemsSearch): Promise<ItemsSearch> {
		if (!s.type) return s
		try {
			const type = await qc.fetchQuery({ ...itemTypeQuery(s.type), staleTime: 0 })
			return dropOutdated(s, type.effectiveFields)
		} catch (err) {
			if (errorCode(err) === 'NOT_FOUND') return dropOutdated(s, null)
			throw err
		}
	}

	async function apply(saved: ItemsSearch) {
		setBusy(true)
		const next = await runAction(() => current(saved))
		setBusy(false)
		// Closed in the meantime: the user no longer wants it.
		if (!next || !open()) return
		setOpen(false)
		props.onChange(patchSearch(next, { sort: props.search.sort, view: props.search.view }))
		if (!samePreset(next, saved)) showToast({ title: m.items_presets_outdated() })
	}

	async function save(e: SubmitEvent) {
		e.preventDefault()
		const entry = { name: name().trim(), values: toPresetValues(props.search) }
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
						empty={presets().length ? undefined : m.items_presets_empty()}
					/>
					<Show when={presets().length}>
						<ul class="stack gap-1">
							<For each={presets()}>
								{(preset, i) => {
									const applied = () => samePreset(preset.search, props.search)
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
												onClick={() => void apply(preset.search)}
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
