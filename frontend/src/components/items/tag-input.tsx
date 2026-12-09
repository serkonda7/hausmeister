// Tag names as removable chips with suggestions from the existing tags; the
// "add" entry takes any typed name (unknown names create the tag on save).
import { useQuery } from '@tanstack/solid-query'
import { TAG_NAME_MAX } from 'shared/src/items/constants'
import { m } from 'shared/src/paraglide/messages'
import { createMemo } from 'solid-js'
import { MultiCombobox } from '~/components/ui/combobox'
import { tagsQuery } from '~/lib/items/queries'

const MAX_TAGS = 30

export function TagInput(props: {
	id: string
	value: string[]
	onChange: (tags: string[]) => void
	disabled?: boolean
}) {
	const tags = useQuery(() => tagsQuery())
	const same = (a: string, b: string) => a.toLocaleLowerCase('de') === b.toLocaleLowerCase('de')
	// Picked names stay in the options so their chips have a label.
	const options = createMemo(() => {
		const names = (tags.data ?? []).map((t) => t.name)
		for (const v of props.value) if (!names.some((n) => same(n, v))) names.push(v)
		return names.map((name) => ({ value: name, label: name }))
	})

	function change(next: string[]) {
		props.onChange(next.slice(0, MAX_TAGS))
	}

	function add(text: string) {
		const next = [...props.value]
		for (const raw of text.split(',')) {
			const name = raw.trim().slice(0, TAG_NAME_MAX)
			if (!name) continue
			// An existing tag keeps its spelling.
			const known = (tags.data ?? []).find((t) => same(t.name, name))?.name ?? name
			if (!next.some((t) => same(t, known))) next.push(known)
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
