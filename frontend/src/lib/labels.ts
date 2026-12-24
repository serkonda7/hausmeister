// German labels for enum values. Keys stay English; text comes from the catalog.

import type { MapAccess, Role } from 'backend/src/authz/ctx'
import { m } from 'shared/src/paraglide/messages'

export const mapAccessLabel = (access: MapAccess): string =>
	({ none: m.map_access_none, read: m.map_access_read, write: m.map_access_write })[access]()

export const roleLabel = (role: Role): string =>
	({ admin: m.role_admin, member: m.role_member, guest: m.role_guest })[role]()
