// The fields of a bibliography entry, inside a form: the entry's own dialog, or
// a new entry while citing it. `readEntry` turns the submitted form into input.
import { useQueryClient } from '@tanstack/solid-query'
import {
	ENTRY_AUTHOR_MAX,
	ENTRY_PUBLISHER_MAX,
	ENTRY_SUBTITLE_MAX,
	ENTRY_TITLE_MAX,
	ENTRY_YEAR_MAX,
} from 'shared/src/bibliography/citation'
import type { CreateEntryInput } from 'shared/src/bibliography/inputs'
import type { EntryRow } from 'shared/src/bibliography/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, Show } from 'solid-js'
import { ItemPicker, searchVisibleItems } from '~/components/item-types/pickers'
import { field } from '~/components/sites/form-dialog'
import { FormRow } from '~/components/ui/form-row'
import { Input } from '~/components/ui/input'
import { bibliographyQuery } from '~/lib/bibliography/queries'
import { findSimilar, type SimilarBy } from '~/lib/bibliography/similar'
import { itemQuery } from '~/lib/items/queries'
import { EntryImport } from './entry-import'
import { asText } from './entry-prompt'
import { SimilarEntries } from './similar-entries'

type Texts = Record<'title' | 'subtitle' | 'author' | 'publisher' | 'year' | 'url', string>

/** The item is only sent when it changed: one the user cannot see stays linked. */
export function readEntry(data: FormData, entry?: EntryRow): CreateEntryInput {
	const itemId = field(data, 'itemId') || null
	return {
		title: field(data, 'title'),
		subtitle: field(data, 'subtitle') || null,
		author: field(data, 'author') || null,
		publisher: field(data, 'publisher') || null,
		year: field(data, 'year') || null,
		url: field(data, 'url') || null,
		...(itemId !== (entry?.item?.id ?? null) && { itemId }),
	}
}

export function EntryFields(props: {
	/** Prefix of the element ids. */
	id: string
	entry?: EntryRow
	/** What a new entry starts with. */
	initial?: Partial<Pick<Texts, 'title' | 'url'>>
	/** Offers to take a similar entry instead. */
	onUse?: (entryId: string) => void
}) {
	const qc = useQueryClient()
	const start = (key: keyof Texts) =>
		props.entry?.[key] ?? (key === 'title' || key === 'url' ? props.initial?.[key] : '') ?? ''
	const [texts, setTexts] = createSignal<Texts>({
		title: start('title'),
		subtitle: start('subtitle'),
		author: start('author'),
		publisher: start('publisher'),
		year: start('year'),
		url: start('url'),
	})
	const [itemId, setItemId] = createSignal(props.entry?.item?.id)

	const ownId = props.entry?.id
	/** Only typing updates it, so it reads the cache and not `props.entry`: saving reloads the
	    list, and the entry just saved would show up as its own double until the form closes. */
	const similar = createMemo(() =>
		findSimilar(
			{ ...texts(), id: ownId, itemId: itemId() },
			qc.getQueryData(bibliographyQuery().queryKey) ?? [],
		),
	)
	const similarBy = (by: SimilarBy) => (
		<SimilarEntries
			entries={similar()
				.filter((s) => s.by === by)
				.map((s) => s.entry)}
			onUse={props.onUse}
		/>
	)

	/** Fills what is still empty from the item, by the field keys of the built-in book type. */
	async function pickItem(id: string | undefined) {
		setItemId(id)
		if (!id) return
		const found = await qc.fetchQuery(itemQuery(id)).catch(() => undefined)
		if (!found || itemId() !== id) return
		const a = found.item.attributes
		setTexts((t) => ({
			...t,
			title: t.title || found.item.name,
			// A title that is already there may include the subtitle.
			subtitle: t.subtitle || (t.title ? '' : asText(a.subtitle)),
			author: t.author || asText(a.authors),
			publisher: t.publisher || asText(a.publisher),
			year: t.year || asText(a.year),
		}))
	}

	const text = (
		key: keyof Texts,
		label: string,
		maxLength: number,
		more: {
			hint?: string
			placeholder?: string
			type?: string
			pattern?: string
			similar?: SimilarBy
		} = {},
	) => (
		<FormRow
			id={`${props.id}-${key}`}
			label={label}
			hint={more.hint}
			required={key === 'title'}
		>
			{(a) => (
				<>
					<Input
						{...a}
						name={key}
						type={more.type ?? 'text'}
						pattern={more.pattern}
						placeholder={more.placeholder}
						maxLength={maxLength}
						autocomplete="off"
						value={texts()[key]}
						onInput={(e) => {
							const value = e.currentTarget.value
							setTexts((t) => ({ ...t, [key]: value }))
						}}
					/>
					{more.similar && similarBy(more.similar)}
				</>
			)}
		</FormRow>
	)

	return (
		<>
			<EntryImport
				id={props.id}
				onFill={(details) => setTexts((t) => ({ ...t, ...details }))}
			/>
			{text('title', m.bib_field_title(), ENTRY_TITLE_MAX, { similar: 'title' })}
			{text('subtitle', m.bib_field_subtitle(), ENTRY_SUBTITLE_MAX)}
			{text('author', m.bib_field_author(), ENTRY_AUTHOR_MAX)}
			{text('publisher', m.bib_field_publisher(), ENTRY_PUBLISHER_MAX, {
				hint: m.bib_field_publisher_hint(),
			})}
			{text('year', m.bib_field_year(), ENTRY_YEAR_MAX)}
			{text('url', m.bib_field_url(), 1000, {
				type: 'url',
				pattern: 'https?://.*',
				placeholder: 'https://',
				similar: 'url',
			})}
			<FormRow
				id={`${props.id}-item`}
				label={m.bib_field_item()}
				hint={m.bib_field_item_hint()}
			>
				{(a) => (
					<>
						<ItemPicker
							id={a.id}
							describedBy={a['aria-describedby']}
							label={m.bib_field_item()}
							value={itemId()}
							search={searchVisibleItems}
							itemName={(id) =>
								id === props.entry?.item?.id ? props.entry.item.name : undefined
							}
							onChange={(v) => void pickItem(typeof v === 'string' ? v : undefined)}
						/>
						{similarBy('item')}
					</>
				)}
			</FormRow>
			<Show when={itemId()}>
				{(id) => <input type="hidden" name="itemId" value={id()} />}
			</Show>
		</>
	)
}
