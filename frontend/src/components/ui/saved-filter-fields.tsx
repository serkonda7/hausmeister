// The user's saved filters in a band above the fields of a filter dialog: apply, save,
// replace and delete them. Render it inside the dialog, so closing drops what was typed.
import { useQuery } from '@tanstack/solid-query'
import { m } from 'shared/src/paraglide/messages'
import {
	sameSavedValues,
	SAVED_FILTER_NAME_MAX,
	type SavedFilterTable,
	type SavedFilterValues,
} from 'shared/src/saved-filters'
import { createComputed, createMemo, createSignal, For, type JSX, Show, untrack } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { FormRow } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { focusFirstField } from '~/components/ui/modal'
import { cn } from '~/lib/cn'
import { actionErrorText } from '~/lib/run-action'
import { savedFiltersQuery, useSavedFilters } from '~/lib/saved-filters'

/** About two rows; the others show on request. */
const COLLAPSED = 6

export function SavedFilterFields(props: {
	table: SavedFilterTable
	/** The name field gets the id `<idPrefix>-name`. */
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
	/** Takes every filter back, the search text too. */
	onClear: () => void
	children: JSX.Element
}) {
	const q = useQuery(() => savedFiltersQuery(props.table))
	const { savedFilters, onSavedFiltersChange } = useSavedFilters(props.table, q)
	const [busy, setBusy] = createSignal(false)
	const [naming, setNaming] = createSignal(false)
	const [name, setName] = createSignal('')
	const [editing, setEditing] = createSignal(false)
	const [expanded, setExpanded] = createSignal(false)
	/**
	 * The filter picked last and what it applied, which may be less than it stores.
	 * `landed` once that was in effect: the page takes a moment to follow.
	 */
	const [picked, setPicked] = createSignal<{
		name: string
		values: SavedFilterValues
		landed?: boolean
	}>()
	/** The name of the filter to delete, once confirmed. */
	const [deleting, setDeleting] = createSignal<string>()
	let band!: HTMLElement

	const values = createMemo(() => props.values)
	/** The saved filters that store exactly what is in effect. */
	const matching = createMemo(() =>
		savedFilters()
			.filter((f) => sameSavedValues(props.normalize(f.values), values()))
			.map((f) => f.name),
	)
	createComputed(() => {
		const current = values()
		const [match] = matching()
		const last = untrack(picked)
		if (!props.narrowed) {
			setNaming(false)
			if (last?.landed) setPicked(undefined)
		} else if (last && sameSavedValues(last.values, current)) {
			setPicked({ ...last, landed: true })
		} else if (match) setPicked({ name: match, values: current, landed: true })
	})
	/** The saved filter that is in effect. */
	const applied = () => {
		const last = picked()?.name
		return last && matching().includes(last) ? last : matching()[0]
	}
	/** The saved filter that was in effect until something was changed. */
	const changed = () => {
		const last = picked()
		return !applied() &&
			props.narrowed &&
			last?.landed &&
			savedFilters().some((f) => f.name === last.name)
			? last.name
			: undefined
	}
	const canSave = () => q.isSuccess && props.narrowed && !applied()
	const replaces = () => savedFilters().some((f) => f.name === name().trim())
	const edit = () => editing() && savedFilters().length > 0
	const showAll = () => expanded() || edit() || savedFilters().length <= COLLAPSED
	const shown = createMemo(() =>
		savedFilters().filter(
			(f, i) => showAll() || i < COLLAPSED || f.name === applied() || f.name === changed(),
		),
	)

	async function toggle(filter: { name: string; values: SavedFilterValues }) {
		setNaming(false)
		if (filter.name === applied()) {
			setPicked(undefined)
			props.onClear()
			return
		}
		const next = await props.onApply(filter.values)
		if (next) setPicked({ name: filter.name, values: next })
	}

	async function save(as: string) {
		const entry = { name: as, values: values() }
		if (!entry.name || !canSave() || busy()) return
		setBusy(true)
		// Its button goes away.
		band.focus()
		const done = await onSavedFiltersChange([
			...savedFilters().filter((f) => f.name !== entry.name),
			entry,
		])
		setBusy(false)
		// Another one may have been applied in the meantime.
		if (!done || !sameSavedValues(entry.values, values())) return
		setPicked({ ...entry, landed: true })
		setNaming(false)
	}

	function startNaming() {
		setName('')
		setNaming(true)
		focusFirstField(band)
	}

	return (
		<div class="stack gap-3 inline-fields">
			<section
				ref={band}
				class={cn('saved-filters stack', !(expanded() || edit()) && 'saved-filters-sticky')}
				aria-label={m.filter_table_saved()}
				tabIndex={-1}
			>
				<div class="row">
					<Icon name="bookmark" size={18} />
					<h3 class="label-text grow">{m.filter_table_saved()}</h3>
					<Show when={savedFilters().length}>
						<Button
							variant="ghost"
							aria-pressed={edit()}
							onClick={() => {
								setNaming(false)
								setEditing(!edit())
							}}
						>
							{edit() ? m.filter_table_saved_done() : m.filter_table_saved_edit()}
						</Button>
					</Show>
				</div>
				<Show when={q.isError}>
					<p role="alert" class="error-text">
						{actionErrorText(q.error)}
					</p>
				</Show>
				<Show when={savedFilters().length}>
					<ul class="cluster">
						<For each={shown()}>
							{(f) => (
								<li class="chip-item">
									<Show
										when={edit()}
										fallback={
											<Button
												variant="outline"
												class={cn(
													'saved-filter',
													f.name === changed() && 'saved-filter-changed',
												)}
												aria-pressed={f.name === applied()}
												title={f.name}
												onClick={() => void toggle(f)}
											>
												<Show when={f.name === applied()}>
													<Icon name="check" size={16} />
												</Show>
												<span class="truncate">{f.name}</span>
												<Show when={f.name === changed()}>
													<span class="no-shrink">
														· {m.filter_table_saved_changed()}
													</span>
												</Show>
											</Button>
										}
									>
										<Button
											variant="outline"
											class="saved-filter danger"
											aria-label={m.items_presets_delete({ name: f.name })}
											title={m.items_presets_delete({ name: f.name })}
											disabled={busy()}
											onClick={() => setDeleting(f.name)}
										>
											<span class="truncate">{f.name}</span>
											<Icon name="trash" size={16} />
										</Button>
									</Show>
								</li>
							)}
						</For>
						<Show when={!edit() && savedFilters().length > COLLAPSED}>
							<li>
								<Button
									variant="ghost"
									aria-expanded={expanded()}
									onClick={() => setExpanded(!expanded())}
								>
									{expanded()
										? m.filter_table_saved_less()
										: m.filter_table_saved_all({
												count: savedFilters().length,
											})}
								</Button>
							</li>
						</Show>
					</ul>
				</Show>
				<Show when={!edit()}>
					<Show when={q.isSuccess && !props.narrowed}>
						<p class="hint">
							{savedFilters().length
								? m.filter_table_saved_hint()
								: m.filter_table_saved_empty()}
						</p>
					</Show>
					<Show when={canSave() && !naming()}>
						<div class="cluster">
							<Show
								when={changed()}
								fallback={
									<Button
										variant="outline"
										disabled={busy()}
										onClick={startNaming}
									>
										<Icon name="bookmark" size={18} />
										{m.filter_table_save_current()}
									</Button>
								}
							>
								{(current) => (
									<>
										<Button
											variant="outline"
											disabled={busy()}
											onClick={() => void save(current())}
										>
											<Icon name="bookmark" size={18} />
											{m.filter_table_save_changes()}
										</Button>
										<Button
											variant="ghost"
											disabled={busy()}
											onClick={startNaming}
										>
											{m.filter_table_save_new()}
										</Button>
									</>
								)}
							</Show>
						</div>
					</Show>
					<Show when={canSave() && naming()}>
						<form
							class="stack"
							onSubmit={(e) => {
								e.preventDefault()
								void save(name().trim())
							}}
						>
							<FormRow
								id={`${props.idPrefix}-name`}
								label={m.filter_table_save_name()}
								hint={
									replaces()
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
										onInput={(e) => setName(e.currentTarget.value)}
									/>
								)}
							</FormRow>
							<div class="cluster push-right">
								<Button
									variant="ghost"
									onClick={() => {
										setNaming(false)
										band.focus()
									}}
								>
									{m.common_cancel()}
								</Button>
								<Button
									type="submit"
									variant="outline"
									disabled={!name().trim() || busy()}
								>
									{m.common_save()}
								</Button>
							</div>
						</form>
					</Show>
				</Show>
			</section>
			{props.children}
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
