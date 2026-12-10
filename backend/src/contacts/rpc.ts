// Procedures for external contacts (admin and member). Logic: ./service.ts.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { idSchema } from 'shared/src/items/inputs'
import { contactInput, updateContactInput } from 'shared/src/loans/inputs'
import { ok, procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { createContact, deleteContact, listContacts, updateContact } from './service'

const roles = ['admin', 'member'] as const

export const contactsRpc = {
	/** ContactRow[] sorted by name. */
	list: procedure({ roles }, ({ ctx }) => listContacts(itemsDb(), ctx)),

	/** Returns { id }. */
	create: procedure({ roles, input: contactInput }, ({ ctx, data }) =>
		createContact(itemsDb(), ctx, data),
	),

	update: procedure({ roles, input: updateContactInput }, ({ ctx, data }) => {
		updateContact(itemsDb(), ctx, data)
		return ok
	}),

	/** CONTACT_IN_USE while the contact has open loans. */
	delete: procedure({ roles, input: type({ id: idSchema }) }, ({ ctx, data }) => {
		deleteContact(itemsDb(), ctx, data.id)
		return ok
	}),
}
