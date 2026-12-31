// The saved filters of the map and the list of entries, one set for both, around the
// fields of the filter dialog: pick one above them, save them below.
import { useQuery } from '@tanstack/solid-query'
import { m } from 'shared/src/paraglide/messages'
import { sameSavedValues, SAVED_FILTER_NAME_MAX } from 'shared/src/saved-filters'
import { createMemo, createSignal, type JSX, Show } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { actionErrorText } from '~/lib/run-action'
import { savedFiltersQuery, useSavedFilters } from '~/lib/saved-filters'
import { fromSiteValues, toSiteValues } from '~/lib/sites/filter-presets'
import { isNarrowed, type SiteFilterSearch } from '~/lib/sites/list-search'

export function SiteFilterPresets(props: {
	search: SiteFilterSearch
	/** Gets every filter, set or not. */
	onChange: (next: SiteFilterSearch) => void
	children: JSX.Element
}) {
	const q = useQuery(() => savedFiltersQuery('sites'))
	const { savedFilters, onSavedFiltersChange } = useSavedFilters('sites', q)
	const [busy, setBusy] = createSignal(false)
	const [name, setName] = createSignal('')
	/** The name of the filter to delete, once confirmed. */
	const [deleting, setDeleting] = createSignal<string>()

	/** The saved filter that is in effect. */
	const applied = createMemo(() => {
		const values = toSiteValues(props.search)
		return savedFilters().find((f) =>
			sameSavedValues(toSiteValues(fromSiteValues(f.values)), values),
		)?.name
	})
	const canSave = () => q.isSuccess && isNarrowed(props.search)
	const replaces = () => savedFilters().some((f) => f.name === name().trim())

	function apply(picked: string) {
		const filter = savedFilters().find((f) => f.name === picked)
		if (!filter) return
		// Saving after a change replaces it, unless another name is entered.
		setName(filter.name)
		props.onChange(fromSiteValues(filter.values))
	}

	async function save(e: SubmitEvent) {
		e.preventDefault()
		const entry = { name: name().trim(), values: toSiteValues(props.search) }
		if (!entry.name || !canSave() || busy()) return
		setBusy(true)
		await onSavedFiltersChange([...savedFilters().filter((f) => f.name !== entry.name), entry])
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
				<FormRow id="sitefilter-saved" label={m.filter_table_saved()}>
					{(a) => (
						<div class="row">
							<div class="grow">
								<Combobox
									id={a.id}
									placeholder={m.sites_filter_saved_pick()}
									options={savedFilters().map((f) => ({
										value: f.name,
										label: f.name,
									}))}
									value={applied() ?? ''}
									onChange={apply}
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
					id="sitefilter-save"
					label={m.sites_filter_save_as()}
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
									name().trim() === applied() ||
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
