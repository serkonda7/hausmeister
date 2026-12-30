// Maps ItemTypeError codes ("CODE" or "CODE:detail", see backend/src/item-types/service.ts)
// from a failed rpc call to German text.
import { splitErrorCode } from 'shared/src/error-text'
import { MAX_TYPE_ICON_BYTES } from 'shared/src/item-types/icons'
import { m } from 'shared/src/paraglide/messages'

export function itemTypeErrorMessage(err: unknown): string {
	const { code, detail } = splitErrorCode(err)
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
		case 'BUILTIN_FIELD':
			return m.types_error_builtin_field()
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
		case 'ICON_FILE_INVALID':
			return m.types_icon_file_invalid()
		case 'ICON_FILE_TOO_LARGE':
			return m.types_icon_file_too_large({ max: MAX_TYPE_ICON_BYTES / 1_000_000 })
		case 'INVALID':
			return m.types_error_invalid({ detail })
		default:
			return m.error_generic()
	}
}
