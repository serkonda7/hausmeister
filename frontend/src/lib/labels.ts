// German labels for enum values. Keys stay English; text comes from the catalog.

import { m } from 'shared/src/paraglide/messages'
import type { Access, TypeAccess } from 'shared/src/roles/rights'

export const accessLabel = (access: Access): string =>
	({ none: m.access_none, read: m.access_read, write: m.access_write })[access]()

export const typeAccessLabel = (access: TypeAccess): string =>
	({ none: m.type_access_none, own: m.type_access_own, all: m.type_access_all })[access]()
