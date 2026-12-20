import { SearchBar as BaseSearchBar, type SearchBarProps } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { onMount } from 'solid-js'

/**
 * `SearchBar` from solid-components with German texts. Only the top bar keeps
 * the Ctrl+K shortcut, so pass `shortcutKey` there; elsewhere it is off.
 */
export function SearchBar(props: SearchBarProps) {
	const bar = (
		<BaseSearchBar
			ariaLabel={m.common_search()}
			placeholder={m.common_search_placeholder()}
			clearLabel={m.common_search_clear()}
			shortcutKey={false}
			shortcutLabel={
				props.shortcutKey ? `Strg ${props.shortcutKey.toUpperCase()}` : undefined
			}
			{...props}
		/>
	)
	onMount(() => {
		// Leave the global shortcut bar alone and avoid opening a touch keyboard.
		if (props.shortcutKey || location.hash) return
		if (!matchMedia('(min-width: 64rem) and (pointer: fine) and (hover: hover)').matches) return
		if (bar instanceof HTMLElement) {
			bar.querySelector('input')?.focus({ preventScroll: true })
		}
	})
	return bar
}
