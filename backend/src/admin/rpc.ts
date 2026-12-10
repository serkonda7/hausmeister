// Procedures for the admin area (users, invites, groups). All are admin-only: `roles: ['admin']` refuses others before the handler runs, and each service function checks the role again.
// Errors are thrown as HttpError with a code as message (e.g. "LAST_ADMIN"); the UI maps codes to German text (packages/shared/src/error-text.ts).
import { z } from 'zod'
import { createInvite, INVITE_MAX_DAYS, listPendingInvites, revokeInvite } from '../auth/invites'
import { getDb } from '../db/client'
import { ROLES } from '../db/schema'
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
const id = z.string().min(1).max(64)
const role = z.enum(ROLES)

export const adminRpc = {
	// --- Users ----------------------------------------------------------------
	listUsers: procedure({ roles }, ({ ctx }) => listUsers(getDb(), ctx)),

	changeRole: procedure({ roles, input: z.object({ userId: id, role }) }, ({ ctx, data }) =>
		changeRole(getDb(), ctx, data),
	),

	setUserDisabled: procedure(
		{ roles, input: z.object({ userId: id, disabled: z.boolean() }) },
		({ ctx, data }) => setUserDisabled(getDb(), ctx, data),
	),

	resetPassword: procedure(
		{ roles, input: z.object({ userId: id, password: z.string().max(200) }) },
		({ ctx, data }) => resetUserPassword(getDb(), ctx, data),
	),

	listUserOptions: procedure({ roles }, ({ ctx }) => listUserOptions(getDb(), ctx)),

	// --- Invites --------------------------------------------------------------
	createInvite: procedure(
		{
			roles,
			input: z.object({
				role,
				expiresInDays: z.number().int().min(1).max(INVITE_MAX_DAYS).optional(),
			}),
		},
		({ ctx, data }) => createInvite(getDb(), ctx, data, getEnv().ORIGIN),
	),

	listInvites: procedure({ roles }, ({ ctx }) => listPendingInvites(getDb(), ctx)),

	revokeInvite: procedure({ roles, input: z.object({ inviteId: id }) }, ({ ctx, data }) =>
		revokeInvite(getDb(), ctx, data.inviteId),
	),

	// --- Groups ---------------------------------------------------------------
	listGroups: procedure({ roles }, ({ ctx }) => listGroups(getDb(), ctx)),

	createGroup: procedure(
		{ roles, input: z.object({ name: z.string().max(200) }) },
		({ ctx, data }) => createGroup(getDb(), ctx, data),
	),

	renameGroup: procedure(
		{ roles, input: z.object({ groupId: id, name: z.string().max(200) }) },
		({ ctx, data }) => renameGroup(getDb(), ctx, data),
	),

	deleteGroup: procedure({ roles, input: z.object({ groupId: id }) }, ({ ctx, data }) =>
		deleteGroup(getDb(), ctx, data),
	),

	addGroupMember: procedure(
		{ roles, input: z.object({ groupId: id, userId: id }) },
		({ ctx, data }) => addGroupMember(getDb(), ctx, data),
	),

	removeGroupMember: procedure(
		{ roles, input: z.object({ groupId: id, userId: id }) },
		({ ctx, data }) => removeGroupMember(getDb(), ctx, data),
	),
}
