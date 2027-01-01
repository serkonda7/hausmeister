// Tag names as removable chips with suggestions from the existing tags; the
// "add" entry takes any typed name (unknown names create the tag on save).
import { useQuery } from '@tanstack/solid-query'
import { TAG_NAME_MAX } from 'shared/src/items/constants'
import { m } from 'shared/src/paraglide/messages'
import { createMemo } from 'solid-js'
import { MultiCombobox } from '~/components/ui/combobox'
import { tagsQuery } from '~/lib/items/queries'
import { steadyData } from '~/lib/steady-data'

const MAX_TAGS = 30

export function TagInput(props: {
	id: string
	value: string[]
	onChange: (tags: string[]) => void
	disabled?: boolean
}) {
	const tags = useQuery(() => tagsQuery())
	const tagList = steadyData(tags)
	const key = (name: string) => name.toLocaleLowerCase('de')
	const catalog = createMemo(() => {
		const known = new Map<string, string>()
		const options = (tagList() ?? []).map(({ name }) => {
			// Keep every visible spelling in the list. Typed input uses the first match.
			const k = key(name)
			if (!known.has(k)) known.set(k, name)
			return { value: name, label: name }
		})
		return { known, options }
	})
	// Picked names stay in the options so their chips have a label.
	const options = createMemo(() => {
		const { known, options } = catalog()
		const extra = new Map<string, string>()
		for (const v of props.value) {
			const k = key(v)
			if (!known.has(k) && !extra.has(k)) extra.set(k, v)
		}
		return extra.size
			? options.concat(Array.from(extra.values(), (name) => ({ value: name, label: name })))
			: options
	})

	function change(next: string[]) {
		props.onChange(next.slice(0, MAX_TAGS))
	}

	function add(text: string) {
		const next = [...props.value]
		const selected = new Set(next.map(key))
		for (const raw of text.split(',')) {
			const name = raw.trim().slice(0, TAG_NAME_MAX)
			if (!name) continue
			// An existing tag keeps its spelling.
			const k = key(name)
			if (selected.has(k)) continue
			selected.add(k)
			next.push(catalog().known.get(k) ?? name)
			if (next.length >= MAX_TAGS) break
		}
		change(next)
	}

	return (
		<MultiCombobox
			id={props.id}
			values={props.value}
			onChange={change}
			options={options()}
			disabled={props.disabled}
			placeholder={m.item_tag_placeholder()}
			onAdd={add}
			addLabel={m.item_tag_add()}
			removeLabel={(name) => m.item_tag_remove({ name })}
		/>
	)
}
