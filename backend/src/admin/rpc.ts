// Procedures for the admin area (users, invites and server status). All are admin-only: `roles: ['admin']` refuses others before the handler runs, and each service function checks the role again.
// Errors are thrown as HttpError with a code as message (e.g. "LAST_ADMIN"); the UI maps codes to German text (packages/shared/src/error-text.ts).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { createInvite, INVITE_MAX_DAYS, listPendingInvites, revokeInvite } from '../auth/invites'
import type { MapAccess, Role } from '../authz/ctx'
import { getDb } from '../db/client'
import { getEnv } from '../env'
import { procedure } from '../rpc/procedure'
import { systemStatus } from './status'
import { changeMapAccess, changeRole, listUsers, resetUserPassword, setUserDisabled } from './users'

const roles = ['admin'] as const
const id = type('1 <= string <= 64')
// Spelled out: ROLES (db/schema.ts) also goes to Drizzle, so the build can't read it. `declare` keeps the two in step.
const role = type.declare<Role>().type("'admin' | 'member' | 'guest'")
const mapAccess = type.declare<MapAccess>().type("'none' | 'read' | 'write'")

export const adminRpc = {
	// --- Users ----------------------------------------------------------------
	listUsers: procedure({ roles }, ({ ctx }) => listUsers(getDb(), ctx)),

	changeRole: procedure({ roles, input: type({ userId: id, role }) }, ({ ctx, data }) =>
		changeRole(getDb(), ctx, data),
	),

	changeMapAccess: procedure({ roles, input: type({ userId: id, mapAccess }) }, ({ ctx, data }) =>
		changeMapAccess(getDb(), ctx, data),
	),

	setUserDisabled: procedure(
		{ roles, input: type({ userId: id, disabled: 'boolean' }) },
		({ ctx, data }) => setUserDisabled(getDb(), ctx, data),
	),

	resetPassword: procedure(
		{ roles, input: type({ userId: id, password: 'string <= 200' }) },
		({ ctx, data }) => resetUserPassword(getDb(), ctx, data),
	),

	// --- Invites --------------------------------------------------------------
	createInvite: procedure(
		{
			roles,
			input: type({
				role,
				'mapAccess?': mapAccess,
				'expiresInDays?': `1 <= number.integer <= ${INVITE_MAX_DAYS}`,
			}),
		},
		({ ctx, data }) => createInvite(getDb(), ctx, data, getEnv().ORIGIN),
	),

	listInvites: procedure({ roles }, ({ ctx }) => listPendingInvites(getDb(), ctx)),

	revokeInvite: procedure({ roles, input: type({ inviteId: id }) }, ({ ctx, data }) =>
		revokeInvite(getDb(), ctx, data.inviteId),
	),

	// --- Status ---------------------------------------------------------------
	status: procedure({ roles }, () => systemStatus(getDb())),
}
