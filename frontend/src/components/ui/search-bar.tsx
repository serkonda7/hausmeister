import { SearchBar as BaseSearchBar, type SearchBarProps } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'

/**
 * `SearchBar` from solid-components with German texts. Only the top bar keeps
 * the Ctrl+K shortcut, so pass `shortcutKey` there; elsewhere it is off.
 */
export function SearchBar(props: SearchBarProps) {
	return (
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
}
