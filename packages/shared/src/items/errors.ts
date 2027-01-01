// Error codes of the items, locations, tags, search and history server
// functions, and their German text. The server throws ItemsError
// (backend/src/items/errors.ts) whose message is "CODE" or "CODE:detail"; that
// reaches the client as the error code (shared/src/rpc.ts). In the UI:
//   const e = parseItemsError(err)   // { code, detail, fieldErrors }
//   if (e.code === "VERSION_CONFLICT") refetch and tell the user
//   itemsErrorText(err)              // German text (falls back to errorText)

import { errorText, splitErrorCode } from '../error-text'
import { m } from '../paraglide/messages'

const ITEMS_ERROR_CODES = [
	'ITEM_NOT_FOUND',
	'ITEM_FORBIDDEN',
	'VERSION_CONFLICT',
	'INVALID_INPUT',
	'TYPE_NOT_FOUND',
	'TYPE_ARCHIVED',
	'ATTRIBUTES_INVALID',
	'OWNER_INVALID',
	'OWNER_NOT_ALLOWED',
	'HOUSEHOLD_PRIVATE',
	'GRANT_INVALID',
	'GRANT_ABOVE_CEILING',
	'LOCATION_NOT_FOUND',
	'LOCATION_FORBIDDEN',
	'LOCATION_CYCLE',
	'LOCATION_NOT_EMPTY',
	'LOCATION_NAME_TAKEN',
	'LOCATION_PHOTO_NOT_FOUND',
	'LOCATION_PHOTO_LIMIT',
	'CONTAINER_NOT_FOUND',
	'CONTAINER_CYCLE',
	'ITEM_TAG_LIMIT',
	'ITEM_LENT',
	'TAG_NOT_FOUND',
	'TAG_NAME_TAKEN',
	'TAG_FORBIDDEN',
	'TAG_MERGE_SELF',
	'SEARCH_ATTRIBUTE_UNKNOWN',
	'SEARCH_ATTRIBUTE_NEEDS_TYPE',
	'CURSOR_INVALID',
	'SHORT_CODE_NOT_FOUND',
	'STOCK_NEGATIVE',
	'STOCK_PORTION_REQUIRED',
	'STOCK_PORTION_NOT_FOUND',
	'STOCK_SPLIT',
	'STOCK_SPLIT_INVALID',
	'STOCK_NOT_TRACKED',
	'STOCK_USER_INVALID',
	'LOAN_NOT_FOUND',
	'LOAN_STATE',
	'LOAN_UNAVAILABLE',
	'LOAN_DUPLICATE',
	'LOAN_ITEM_GONE',
	'LOAN_QUANTITY',
	'LOAN_BORROWER_INVALID',
	'CONTACT_NOT_FOUND',
	'CONTACT_IN_USE',
	'TRANSFER_NOT_FOUND',
	'TRANSFER_STATE',
	'TRANSFER_STALE',
	'TRANSFER_PENDING',
	'TRANSFER_SAME_OWNER',
	'TRANSFER_TO_SELF',
	'ISBN_INVALID',
	'RELATION_SELF',
	'RELATION_EXISTS',
	'RELATION_NOT_FOUND',
	'RELATION_CYCLE',
	'RELATION_LIMIT',
	'SITE_NOT_FOUND',
	'SITE_FORBIDDEN',
	'SITE_PHOTO_NOT_FOUND',
	'SITE_SOURCE_NOT_FOUND',
	'SITE_PART_NOT_FOUND',
	'SITE_PART_LIMIT',
	'SITE_REVISION_NOT_FOUND',
	'MAP_PIN_NOT_FOUND',
	'BIBLIOGRAPHY_NOT_FOUND',
	'BIBLIOGRAPHY_FORBIDDEN',
	'BIBLIOGRAPHY_IN_USE',
	'BIBLIOGRAPHY_DOCUMENT_NOT_FOUND',
	'BIBLIOGRAPHY_DOCUMENT_EXISTS',
	'BIBLIOGRAPHY_DOCUMENT_INCOMPLETE',
	'SHARE_NOT_FOUND',
	'SHARE_EXPIRY_INVALID',
	'SHARE_PASSWORD_WRONG',
] as const
export type ItemsErrorCode = (typeof ITEMS_ERROR_CODES)[number]

export type ParsedItemsError = {
	code: ItemsErrorCode | null
	detail: string
	/** ATTRIBUTES_INVALID: attribute key -> German message (for the form). */
	fieldErrors: Record<string, string>
}

export function parseItemsError(err: unknown): ParsedItemsError {
	const { code: head, detail } = splitErrorCode(err)
	const code = (ITEMS_ERROR_CODES as readonly string[]).includes(head)
		? (head as ItemsErrorCode)
		: null
	let fieldErrors: Record<string, string> = {}
	if (code === 'ATTRIBUTES_INVALID' && detail) {
		try {
			const parsed = JSON.parse(detail) as unknown
			if (parsed && typeof parsed === 'object') fieldErrors = parsed as Record<string, string>
		} catch {
			// not JSON: no field errors
		}
	}
	return { code, detail, fieldErrors }
}

/** PrincipalError details of OWNER_INVALID / GRANT_INVALID. */
function principalText(detail: string): string {
	switch (detail) {
		case 'USER_NOT_FOUND':
			return m.items_error_principal_user_not_found()
		case 'USER_DISABLED':
			return m.items_error_principal_user_disabled()
		case 'USER_MAY_NOT_OWN':
			return m.items_error_principal_may_not_own()
		default:
			return m.items_error_principal_invalid()
	}
}

export function itemsErrorText(err: unknown): string {
	const { code, detail } = parseItemsError(err)
	switch (code) {
		case 'ITEM_NOT_FOUND':
			return m.items_error_not_found()
		case 'ITEM_FORBIDDEN':
			return m.items_error_forbidden()
		case 'VERSION_CONFLICT':
			return m.items_error_version_conflict()
		case 'INVALID_INPUT':
			return m.items_error_invalid_input()
		case 'TYPE_NOT_FOUND':
			return m.items_error_type_not_found()
		case 'TYPE_ARCHIVED':
			return m.items_error_type_archived()
		case 'ATTRIBUTES_INVALID':
			return m.items_error_attributes_invalid()
		case 'OWNER_INVALID':
		case 'GRANT_INVALID':
			return principalText(detail)
		case 'OWNER_NOT_ALLOWED':
			return m.items_error_owner_not_allowed()
		case 'HOUSEHOLD_PRIVATE':
			return m.items_error_household_private()
		case 'GRANT_ABOVE_CEILING':
			return m.items_error_grant_above_ceiling()
		case 'LOCATION_NOT_FOUND':
			return m.locations_error_not_found()
		case 'LOCATION_FORBIDDEN':
			return m.locations_error_forbidden()
		case 'LOCATION_CYCLE':
			return m.locations_error_cycle()
		case 'LOCATION_NOT_EMPTY':
			return m.locations_error_not_empty()
		case 'LOCATION_PHOTO_NOT_FOUND':
			return m.locations_error_photo_not_found()
		case 'LOCATION_PHOTO_LIMIT':
			return m.locations_error_photo_limit({ max: detail || '30' })
		case 'LOCATION_NAME_TAKEN':
			return m.locations_error_name_taken()
		case 'CONTAINER_NOT_FOUND':
			return m.items_error_container_not_found()
		case 'CONTAINER_CYCLE':
			return m.items_error_container_cycle()
		case 'ITEM_TAG_LIMIT':
			return m.items_error_tag_limit()
		case 'ITEM_LENT':
			return m.items_error_lent()
		case 'TAG_NOT_FOUND':
			return m.tags_error_not_found()
		case 'TAG_NAME_TAKEN':
			return m.tags_error_name_taken()
		case 'TAG_FORBIDDEN':
			return m.tags_error_forbidden()
		case 'TAG_MERGE_SELF':
			return m.tags_error_merge_self()
		case 'SEARCH_ATTRIBUTE_UNKNOWN':
		case 'SEARCH_ATTRIBUTE_NEEDS_TYPE':
			return m.search_error_attribute()
		case 'CURSOR_INVALID':
			return m.search_error_cursor()
		case 'SHORT_CODE_NOT_FOUND':
			return m.search_error_short_code()
		case 'STOCK_NEGATIVE':
			return m.stock_error_negative()
		case 'STOCK_PORTION_REQUIRED':
			return m.stock_error_portion_required()
		case 'STOCK_PORTION_NOT_FOUND':
			return m.stock_error_portion_not_found()
		case 'STOCK_SPLIT':
			return m.stock_error_split()
		case 'STOCK_SPLIT_INVALID':
			return m.stock_error_split_invalid()
		case 'STOCK_NOT_TRACKED':
			return m.stock_error_not_tracked()
		case 'STOCK_USER_INVALID':
			return m.stock_error_user_invalid()
		case 'LOAN_NOT_FOUND':
			return m.loans_error_not_found()
		case 'LOAN_STATE':
			return m.loans_error_state()
		case 'LOAN_UNAVAILABLE':
			return m.loans_error_unavailable()
		case 'LOAN_DUPLICATE':
			return m.loans_error_duplicate()
		case 'LOAN_ITEM_GONE':
			return m.loans_error_item_gone()
		case 'LOAN_QUANTITY':
			return m.loans_error_quantity()
		case 'LOAN_BORROWER_INVALID':
			return m.loans_error_borrower()
		case 'CONTACT_NOT_FOUND':
			return m.contacts_error_not_found()
		case 'CONTACT_IN_USE':
			return m.contacts_error_in_use()
		case 'TRANSFER_NOT_FOUND':
			return m.transfers_error_not_found()
		case 'TRANSFER_STATE':
			return m.transfers_error_state()
		case 'TRANSFER_STALE':
			return m.transfers_error_stale()
		case 'TRANSFER_PENDING':
			return m.transfers_error_pending()
		case 'TRANSFER_SAME_OWNER':
			return m.transfers_error_same_owner()
		case 'TRANSFER_TO_SELF':
			return m.transfers_error_to_self()
		case 'ISBN_INVALID':
			return m.scan_isbn_invalid()
		case 'RELATION_SELF':
			return m.relations_error_self()
		case 'RELATION_EXISTS':
			return m.relations_error_exists()
		case 'RELATION_NOT_FOUND':
			return m.relations_error_not_found()
		case 'RELATION_CYCLE':
			return m.relations_error_cycle()
		case 'RELATION_LIMIT':
			return m.relations_error_limit({ max: detail || '200' })
		case 'SITE_NOT_FOUND':
			return m.sites_error_not_found()
		case 'SITE_FORBIDDEN':
			return m.sites_error_forbidden()
		case 'SITE_PHOTO_NOT_FOUND':
			return m.sites_error_photo_not_found()
		case 'SITE_SOURCE_NOT_FOUND':
			return m.sites_error_source_not_found()
		case 'SITE_PART_NOT_FOUND':
			return m.sites_error_part_not_found()
		case 'SITE_PART_LIMIT':
			return m.sites_error_part_limit({ max: detail || '50' })
		case 'SITE_REVISION_NOT_FOUND':
			return m.sites_error_revision_not_found()
		case 'MAP_PIN_NOT_FOUND':
			return m.mappin_error_not_found()
		case 'BIBLIOGRAPHY_NOT_FOUND':
			return m.bib_error_not_found()
		case 'BIBLIOGRAPHY_FORBIDDEN':
			return m.bib_error_forbidden()
		case 'BIBLIOGRAPHY_IN_USE':
			return m.bib_error_in_use()
		case 'BIBLIOGRAPHY_DOCUMENT_NOT_FOUND':
			return m.bib_doc_error_not_found()
		case 'BIBLIOGRAPHY_DOCUMENT_EXISTS':
			return m.bib_doc_error_exists()
		case 'BIBLIOGRAPHY_DOCUMENT_INCOMPLETE':
			return m.bib_doc_error_incomplete()
		case 'SHARE_NOT_FOUND':
			return m.share_invalid()
		case 'SHARE_EXPIRY_INVALID':
			return m.share_error_expiry()
		case 'SHARE_PASSWORD_WRONG':
			return m.share_error_password()
		default:
			return errorText(err)
	}
}
