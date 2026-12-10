// Procedures for the admin area (users, invites, groups). All are admin-only: `roles: ['admin']` refuses others before the handler runs, and each service function checks the role again.
// Errors are thrown as HttpError with a code as message (e.g. "LAST_ADMIN"); the UI maps codes to German text (packages/shared/src/error-text.ts).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { createInvite, INVITE_MAX_DAYS, listPendingInvites, revokeInvite } from '../auth/invites'
import type { Role } from '../authz/ctx'
import { getDb } from '../db/client'
import { getEnv } from '../env'
import { procedure } from '../rpc/procedure'
import {
	addGroupMember,
	createGroup,
	deleteGroup,
	listGroups,
	removeGroupMember,
	renameGroup,
} from './groups'
import { changeRole, listUserOptions, listUsers, resetUserPassword, setUserDisabled } from './users'

const roles = ['admin'] as const
const id = type('1 <= string <= 64')
// Spelled out: ROLES (db/schema.ts) also goes to Drizzle, so the build can't read it. `declare` keeps the two in step.
const role = type.declare<Role>().type("'admin' | 'member' | 'guest'")

export const adminRpc = {
	// --- Users ----------------------------------------------------------------
	listUsers: procedure({ roles }, ({ ctx }) => listUsers(getDb(), ctx)),

	changeRole: procedure({ roles, input: type({ userId: id, role }) }, ({ ctx, data }) =>
		changeRole(getDb(), ctx, data),
	),

	setUserDisabled: procedure(
		{ roles, input: type({ userId: id, disabled: 'boolean' }) },
		({ ctx, data }) => setUserDisabled(getDb(), ctx, data),
	),

	resetPassword: procedure(
		{ roles, input: type({ userId: id, password: 'string <= 200' }) },
		({ ctx, data }) => resetUserPassword(getDb(), ctx, data),
	),

	listUserOptions: procedure({ roles }, ({ ctx }) => listUserOptions(getDb(), ctx)),

	// --- Invites --------------------------------------------------------------
	createInvite: procedure(
		{
			roles,
			input: type({
				role,
				'expiresInDays?': `1 <= number.integer <= ${INVITE_MAX_DAYS}`,
			}),
		},
		({ ctx, data }) => createInvite(getDb(), ctx, data, getEnv().ORIGIN),
	),

	listInvites: procedure({ roles }, ({ ctx }) => listPendingInvites(getDb(), ctx)),

	revokeInvite: procedure({ roles, input: type({ inviteId: id }) }, ({ ctx, data }) =>
		revokeInvite(getDb(), ctx, data.inviteId),
	),

	// --- Groups ---------------------------------------------------------------
	listGroups: procedure({ roles }, ({ ctx }) => listGroups(getDb(), ctx)),

	createGroup: procedure({ roles, input: type({ name: 'string <= 200' }) }, ({ ctx, data }) =>
		createGroup(getDb(), ctx, data),
	),

	renameGroup: procedure(
		{ roles, input: type({ groupId: id, name: 'string <= 200' }) },
		({ ctx, data }) => renameGroup(getDb(), ctx, data),
	),

	deleteGroup: procedure({ roles, input: type({ groupId: id }) }, ({ ctx, data }) =>
		deleteGroup(getDb(), ctx, data),
	),

	addGroupMember: procedure(
		{ roles, input: type({ groupId: id, userId: id }) },
		({ ctx, data }) => addGroupMember(getDb(), ctx, data),
	),

	removeGroupMember: procedure(
		{ roles, input: type({ groupId: id, userId: id }) },
		({ ctx, data }) => removeGroupMember(getDb(), ctx, data),
	),
}
