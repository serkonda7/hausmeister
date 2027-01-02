// Pickers for `user` and `item` fields.
import { useQuery } from '@tanstack/solid-query'
import { listOf } from 'shared/src/item-types/fields'
import { m } from 'shared/src/paraglide/messages'
import { batch, createMemo, createSignal, Show } from 'solid-js'
import { Combobox, MultiCombobox } from '~/components/ui/combobox'
import { pickerUsersQuery } from '~/lib/item-types/queries'
import { rpc } from '~/lib/rpc'
import { actionErrorText } from '~/lib/run-action'

const idsOf = (value: unknown) => listOf(value).filter((id): id is string => typeof id === 'string')

/**
 * Active users from the server (cached); id -> name lookup for display. Only
 * admins and members may load the list; pass `enabled` false where names come
 * from elsewhere (the item page has ItemDetail.references.users).
 */
export function usePickerUsers(enabled: () => boolean = () => true) {
	const q = useQuery(() => ({ ...pickerUsersQuery(), enabled: enabled() }))
	const byId = createMemo(() => new Map((q.data ?? []).map((u) => [u.id, u.displayName])))
	return { query: q, users: () => q.data ?? [], nameOf: (id: string) => byId().get(id) }
}

type BaseProps = {
	id: string
	describedBy?: string
	invalid?: boolean
	disabled?: boolean
	onBlur?: () => void
}

/** Single user: a combobox with a "nobody" entry. Multiple: a multi-select with chips. */
export function UserPicker(
	props: BaseProps & {
		multiple?: boolean
		value: unknown
		onChange: (v: string | string[] | undefined) => void
	},
) {
	const { query, users } = usePickerUsers()
	const selected = () => idsOf(props.value)
	// Keep ids of users that are no longer listed (e.g. disabled) visible and selectable.
	const options = () => [
		...selected()
			.filter((id) => !users().some((u) => u.id === id))
			.map((id) => ({ value: id, label: m.field_unknown_user() })),
		...users().map((u) => ({ value: u.id, label: u.displayName })),
	]
	return (
		<>
			<Show when={query.isError}>
				<p class="error-text">{m.field_user_load_failed()}</p>
			</Show>
			<Show
				when={props.multiple}
				fallback={
					<Combobox
						id={props.id}
						describedBy={props.describedBy}
						invalid={props.invalid}
						disabled={props.disabled}
						options={options()}
						emptyLabel={m.field_user_none()}
						value={selected()[0] ?? ''}
						onChange={(v) => props.onChange(v || undefined)}
						onBlur={props.onBlur}
					/>
				}
			>
				<MultiCombobox
					id={props.id}
					describedBy={props.describedBy}
					invalid={props.invalid}
					disabled={props.disabled}
					options={options()}
					values={selected()}
					onChange={(next) => props.onChange(next.length ? next : undefined)}
					onBlur={props.onBlur}
				/>
			</Show>
		</>
	)
}

export type ItemSearchResult = { id: string; name: string }
/** Searches items the caller may see. */
export type ItemSearchFn = (query: string) => Promise<ItemSearchResult[]>

/** The real item search (visible, not gone, max 20) via rpc.search.pick. */
export const searchVisibleItems: ItemSearchFn = (q) => rpc.search.pick({ q })

/** Shorter texts match too much. */
const MIN_SEARCH = 2

/** Item reference picker: a combobox that searches on the server. */
export function ItemPicker(
	props: BaseProps & {
		multiple?: boolean
		value: unknown
		onChange: (v: string | string[] | undefined) => void
		search: ItemSearchFn
		placeholder?: string
		/** Names for ids that came from storage rather than from a search. */
		itemName?: (id: string) => string | undefined
	},
) {
	const [results, setResults] = createSignal<ItemSearchResult[]>([])
	const [loading, setLoading] = createSignal(false)
	const [error, setError] = createSignal<string>()
	const names = new Map<string, string>()
	let latest = 0

	const selected = () => idsOf(props.value)
	const option = (it: ItemSearchResult) => ({ value: it.id, label: it.name })
	const selectedOptions = () =>
		selected().map((id) =>
			option({ id, name: names.get(id) ?? props.itemName?.(id) ?? m.field_unknown_item() }),
		)

	async function runSearch(q: string) {
		const mine = ++latest
		batch(() => {
			setResults([])
			setError(undefined)
			setLoading(q !== '')
		})
		// Cleared, too short or closed.
		if (!q) return
		try {
			const found = await props.search(q)
			if (mine !== latest) return
			for (const it of found) names.set(it.id, it.name)
			setResults(found)
		} catch (err) {
			if (mine === latest) setError(actionErrorText(err))
		} finally {
			if (mine === latest) setLoading(false)
		}
	}

	const shared = () => ({
		id: props.id,
		describedBy: props.describedBy,
		invalid: props.invalid,
		disabled: props.disabled,
		onBlur: props.onBlur,
		placeholder: props.placeholder ?? m.field_item_search(),
		onSearch: (q: string) => void runSearch(q),
		minSearchLength: MIN_SEARCH,
		minSearchLabel: m.field_item_search_min({ count: MIN_SEARCH }),
		options: results().map(option),
		selectedOptions: selectedOptions(),
		loading: loading(),
		error: error(),
	})
	return (
		<Show
			when={props.multiple}
			fallback={
				<Combobox
					{...shared()}
					emptyLabel={selected().length ? m.field_item_none() : undefined}
					value={selected()[0] ?? ''}
					onChange={(v) => props.onChange(v || undefined)}
				/>
			}
		>
			<MultiCombobox
				{...shared()}
				values={selected()}
				onChange={(next) => props.onChange(next.length ? next : undefined)}
			/>
		</Show>
	)
}
