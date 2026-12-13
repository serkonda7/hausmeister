// Maps ItemTypeError codes ("CODE" or "CODE:detail", see server/item-types/service.ts)
// from a failed rpc call to German text.
import { m } from 'shared/src/paraglide/messages'

export function itemTypeErrorMessage(err: unknown): string {
	const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
	const i = raw.indexOf(':')
	const code = i === -1 ? raw : raw.slice(0, i)
	const detail = i === -1 ? '' : raw.slice(i + 1)
	switch (code) {
		case 'NOT_FOUND':
			return m.types_error_not_found()
		case 'FORBIDDEN':
			return m.types_error_forbidden()
		case 'NOT_CREATOR':
			return m.types_readonly_not_creator()
		case 'IN_USE_BY_OTHERS':
			return m.types_readonly_in_use()
		case 'HAS_ITEMS':
			return m.types_error_has_items()
		case 'HAS_CHILDREN':
			return m.types_error_has_children()
		case 'KEY_COLLISION':
			return m.types_error_key_collision()
		case 'CYCLE':
			return m.types_error_cycle()
		case 'PARENT_NOT_FOUND':
			return m.types_error_parent()
		case 'INVALID_ICON':
			return m.types_error_icon()
		case 'ICON_UNAVAILABLE':
			return m.types_icon_unavailable()
		case 'INVALID':
			return m.types_error_invalid({ detail })
		default:
			return m.error_generic()
	}
}
