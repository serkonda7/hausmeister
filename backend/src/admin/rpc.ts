// Procedures for the admin area (users, roles, invites and server status). All are admin-only: `needs: 'admin'` refuses others before the handler runs, and each service function checks the role again.
// Errors are thrown as HttpError with a code as message (e.g. "LAST_ADMIN"); the UI maps codes to German text (packages/shared/src/error-text.ts).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { createRoleInput, roleIdSchema, updateRoleInput } from 'shared/src/roles/inputs'
import { createInvite, INVITE_MAX_DAYS, listPendingInvites, revokeInvite } from '../auth/invites'
import { getDb } from '../db/client'
import { getEnv } from '../env'
import { ok, procedure } from '../rpc/procedure'
import { createRole, deleteRole, listRoles, updateRole } from './roles'
import { systemStatus } from './status'
import { changeRole, listUsers, resetUserPassword, setUserDisabled } from './users'

const needs = 'admin'
const id = type('1 <= string <= 64')

export const adminRpc = {
	// --- Users ----------------------------------------------------------------
	listUsers: procedure({ needs }, ({ ctx }) => listUsers(getDb(), ctx)),

	changeRole: procedure(
		{ needs, input: type({ userId: id, role: roleIdSchema }) },
		({ ctx, data }) => changeRole(getDb(), ctx, data),
	),

	setUserDisabled: procedure(
		{ needs, input: type({ userId: id, disabled: 'boolean' }) },
		({ ctx, data }) => setUserDisabled(getDb(), ctx, data),
	),

	resetPassword: procedure(
		{ needs, input: type({ userId: id, password: 'string <= 200' }) },
		({ ctx, data }) => resetUserPassword(getDb(), ctx, data),
	),

	// --- Roles ----------------------------------------------------------------
	listRoles: procedure({ needs }, ({ ctx }) => listRoles(getDb(), ctx)),

	createRole: procedure({ needs, input: createRoleInput }, ({ ctx, data }) =>
		createRole(getDb(), ctx, data),
	),

	updateRole: procedure({ needs, input: updateRoleInput }, ({ ctx, data }) => {
		updateRole(getDb(), ctx, data)
		return ok
	}),

	deleteRole: procedure({ needs, input: type({ id: roleIdSchema }) }, ({ ctx, data }) => {
		deleteRole(getDb(), ctx, data.id)
		return ok
	}),

	// --- Invites --------------------------------------------------------------
	createInvite: procedure(
		{
			needs,
			input: type({
				role: roleIdSchema,
				'expiresInDays?': `1 <= number.integer <= ${INVITE_MAX_DAYS}`,
			}),
		},
		({ ctx, data }) => createInvite(getDb(), ctx, data, getEnv().ORIGIN),
	),

	listInvites: procedure({ needs }, ({ ctx }) => listPendingInvites(getDb(), ctx)),

	revokeInvite: procedure({ needs, input: type({ inviteId: id }) }, ({ ctx, data }) =>
		revokeInvite(getDb(), ctx, data.inviteId),
	),

	// --- Status ---------------------------------------------------------------
	status: procedure({ needs }, () => systemStatus(getDb())),
}
