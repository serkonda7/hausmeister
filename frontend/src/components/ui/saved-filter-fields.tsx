// The user's saved filters in one line above the fields of a filter dialog: the ones used
// last as chips, all of them in a list. Render it inside the dialog, so closing drops what
// was typed.
import { useQuery } from '@tanstack/solid-query'
import { m } from 'shared/src/paraglide/messages'
import {
	sameSavedValues,
	SAVED_FILTER_NAME_MAX,
	type SavedFilterTable,
	type SavedFilterValues,
} from 'shared/src/saved-filters'
import { createComputed, createMemo, createSignal, type JSX, Show, untrack } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { focusFirstField } from '~/components/ui/modal'
import { SavedFilterChips } from '~/components/ui/saved-filter-chips'
import { SavedFilterList } from '~/components/ui/saved-filter-list'
import { actionErrorText } from '~/lib/run-action'
import {
	recentSavedFilters,
	rememberSavedFilter,
	savedFiltersQuery,
	useSavedFilters,
} from '~/lib/saved-filters'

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
	/** The names of the first chips. Stays while the dialog is open, so chips don't move when tapped. */
	const [front, setFront] = createSignal(recentSavedFilters(props.table))
	/** How many saved filters have no chip in view. */
	const [hidden, setHidden] = createSignal(0)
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
	const active = () => applied() ?? changed()
	const toFront = (name: string) =>
		setFront((names) => [name, ...names.filter((n) => n !== name)])
	const ordered = createMemo(() => {
		const rank = new Map(front().map((n, i) => [n, i]))
		const of = (f: { name: string }) => rank.get(f.name) ?? rank.size
		return [...savedFilters()].sort((a, b) => of(a) - of(b))
	})
	// The one in effect when the dialog opens comes first.
	let opened = false
	createComputed(() => {
		if (opened || !q.isSuccess) return
		opened = true
		const name = untrack(active)
		if (name) toFront(name)
	})
	const visible = () => q.isError || savedFilters().length > 0 || canSave()

	async function toggle(filter: { name: string; values: SavedFilterValues }) {
		setNaming(false)
		if (filter.name === applied()) {
			setPicked(undefined)
			props.onClear()
			return
		}
		const next = await props.onApply(filter.values)
		if (!next) return
		rememberSavedFilter(props.table, filter.name)
		setPicked({ name: filter.name, values: next })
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
		if (done) rememberSavedFilter(props.table, entry.name)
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

	/** Replaces the filter that was changed, otherwise asks for a name. */
	const saveOrName = () => {
		const name = changed()
		if (name) void save(name)
		else startNaming()
	}
	const saveLabel = () =>
		changed() ? m.filter_table_save_changes() : m.filter_table_save_current()

	const bar = () => (
		<Show
			when={savedFilters().length}
			fallback={
				<Show when={canSave()}>
					<div class="row">
						<Button variant="outline" disabled={busy()} onClick={startNaming}>
							<Icon name="bookmark" size={18} />
							{m.filter_table_save_current()}
						</Button>
					</div>
				</Show>
			}
		>
			<div class="row">
				<Icon name="bookmark" size={18} class="wide-only" />
				<SavedFilterChips
					filters={ordered()}
					applied={applied()}
					changed={changed()}
					onPick={(f) => void toggle(f)}
					onHidden={setHidden}
					onActiveHidden={toFront}
				/>
				<Show when={canSave()}>
					<Button
						variant="outline"
						size="icon"
						class="no-shrink"
						aria-label={saveLabel()}
						title={saveLabel()}
						disabled={busy()}
						onClick={saveOrName}
					>
						<Icon name="bookmark" size={18} />
					</Button>
				</Show>
				<SavedFilterList
					filters={savedFilters()}
					hidden={hidden()}
					applied={applied()}
					changed={changed()}
					busy={busy()}
					onPick={(f) => void toggle(f)}
					onDelete={setDeleting}
					onSaveNew={canSave() ? startNaming : undefined}
				/>
			</div>
		</Show>
	)

	return (
		<div class="stack gap-3 inline-fields">
			<Show when={visible()}>
				<section
					ref={band}
					class="saved-filters stack"
					aria-label={m.filter_table_saved()}
					tabIndex={-1}
				>
					<Show when={q.isError}>
						<p role="alert" class="error-text">
							{actionErrorText(q.error)}
						</p>
					</Show>
					<Show when={canSave() && naming()} fallback={bar()}>
						<form
							class="stack"
							onSubmit={(e) => {
								e.preventDefault()
								void save(name().trim())
							}}
						>
							<div class="row">
								<Input
									id={`${props.idPrefix}-name`}
									class="grow"
									aria-label={m.filter_table_save_name()}
									aria-describedby={`${props.idPrefix}-name-hint`}
									placeholder={m.filter_table_save_name()}
									value={name()}
									maxlength={SAVED_FILTER_NAME_MAX}
									autocomplete="off"
									onInput={(e) => setName(e.currentTarget.value)}
								/>
								<Button
									type="submit"
									variant="outline"
									disabled={!name().trim() || busy()}
								>
									{m.common_save()}
								</Button>
								<Button
									variant="ghost"
									size="icon"
									aria-label={m.common_cancel()}
									title={m.common_cancel()}
									onClick={() => {
										setNaming(false)
										band.focus()
									}}
								>
									<Icon name="x" size={18} />
								</Button>
							</div>
							<p
								id={`${props.idPrefix}-name-hint`}
								class="hint hide-empty"
								role="status"
							>
								{replaces() ? m.items_presets_replace_hint() : ''}
							</p>
						</form>
					</Show>
				</section>
			</Show>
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
