import { SearchBar as BaseSearchBar, type SearchBarProps } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { onMount } from 'solid-js'

/**
 * `SearchBar` from solid-components with German texts and without its Ctrl+K
 * shortcut, which opens the command palette.
 */
export function SearchBar(props: Omit<SearchBarProps, 'shortcutKey' | 'shortcutLabel'>) {
	const bar = (
		<BaseSearchBar
			ariaLabel={m.common_search()}
			placeholder={m.common_search_placeholder()}
			clearLabel={m.common_search_clear()}
			{...props}
			shortcutKey={false}
		/>
	)
	onMount(() => {
		// Avoid opening a touch keyboard.
		if (location.hash) return
		if (!matchMedia('(min-width: 64rem) and (pointer: fine) and (hover: hover)').matches) return
		if (bar instanceof HTMLElement) {
			bar.querySelector('input')?.focus({ preventScroll: true })
		}
	})
	return bar
}
