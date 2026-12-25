// Input schemas of the role procedures (admin.createRole, admin.updateRole).
import '../arktype.config'
import { type } from 'arktype'
import { ROLE_DESCRIPTION_MAX, ROLE_NAME_MAX } from './constants'
import type { Access, TypeAccess } from './rights'

export const roleIdSchema = type('1 <= string <= 64')
// Spelled out: the constants in ./rights.ts also go to Drizzle, so the build can't read them. `declare` keeps the two in step.
const access = type.declare<Access>().type("'none' | 'read' | 'write'")
const typeAccess = type.declare<TypeAccess>().type("'none' | 'own' | 'all'")

const fields = {
	name: type('string.trim').to(`1 <= string <= ${ROLE_NAME_MAX}`),
	'description?': type('string.trim')
		.to(`string <= ${ROLE_DESCRIPTION_MAX}`)
		.pipe((v) => (v === '' ? null : v))
		.or('null'),
	rights: type({
		items: access,
		map: access,
		types: typeAccess,
		lending: 'boolean',
		tags: 'boolean',
		links: 'boolean',
	}),
} as const

export const createRoleInput = type(fields)
export type CreateRoleInput = typeof createRoleInput.inferIn
/** Replaces the whole role. */
export const updateRoleInput = type({ id: roleIdSchema, ...fields })
export type UpdateRoleInput = typeof updateRoleInput.inferIn
