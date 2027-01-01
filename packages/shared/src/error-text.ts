// Maps error codes thrown by procedures (HttpError / UserInputError
// messages such as "LAST_ADMIN") to German text. Unknown errors get the
// generic message, so internals never reach the UI.
import { m } from './paraglide/messages'

const TEXT: Record<string, () => string> = {
	GOOGLE_FAILED: m.google_failed,
	SESSION_NOT_FRESH: m.google_recent_login,
	USERNAME_INVALID: m.auth_error_username_invalid,
	USERNAME_TAKEN: m.auth_error_username_taken,
	PASSWORD_TOO_SHORT: m.auth_error_password_too_short,
	PASSWORD_TOO_LONG: m.auth_error_password_too_long,
	DISPLAY_NAME_REQUIRED: m.auth_error_display_name,
	RATE_LIMITED: m.auth_error_rate_limited,
	INVITE_INVALID: m.invite_invalid,
	NOT_FOUND: m.auth_error_not_found,
	ACCESS_TOKEN_LIMIT: m.account_tokens_error_limit,
	LAST_ADMIN: m.admin_users_error_last_admin,
	ROLE_NOT_FOUND: m.roles_error_not_found,
	ROLE_FIXED: m.roles_error_fixed,
	ROLE_NAME_TAKEN: m.roles_error_name_taken,
	ROLE_IN_USE: m.roles_error_in_use,
	LOSTPLACE_UNAVAILABLE: m.sitenearby_error_unavailable,
	MAP_LINK_UNSUPPORTED: m.siteimport_link_unsupported,
	MAP_LINK_NOT_PUBLIC: m.siteimport_link_not_public,
	MAP_LINK_TOO_LARGE: m.siteimport_link_too_large,
	MAP_LINK_UNAVAILABLE: m.siteimport_link_unavailable,
	SELF_DISABLE: m.admin_users_error_self_disable,
}

export function errorCode(err: unknown): string | undefined {
	return err instanceof Error ? err.message : undefined
}

/** Splits "CODE:detail" messages; `detail` is empty without a colon. */
export function splitErrorCode(err: unknown): { code: string; detail: string } {
	const raw = typeof err === 'string' ? err : (errorCode(err) ?? '')
	const i = raw.indexOf(':')
	return i === -1
		? { code: raw, detail: '' }
		: { code: raw.slice(0, i), detail: raw.slice(i + 1) }
}

export function errorText(err: unknown): string {
	const code = errorCode(err)
	return (code && TEXT[code]?.()) || m.error_generic()
}

/** Procedures and routes answer this when the session is gone (backend/src/rpc/router.ts, http/require-auth.ts). */
export const isSignedOutError = (err: unknown) => errorCode(err) === 'Not authenticated'

/** Full reload to /login, keeping the current page as the redirect target. */
export function goToLogin() {
	const here = window.location.pathname + window.location.search
	window.location.assign(`/login?redirect=${encodeURIComponent(here)}`)
}
