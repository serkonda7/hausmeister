// Procedures for the bibliography. Logic and permission checks: ./service.ts.
import { createEntryInput, entryIdInput, updateEntryInput } from 'shared/src/bibliography/inputs'
import { getDb } from '../db/client'
import { ok, procedure } from '../rpc/procedure'
import { createEntry, deleteEntry, listEntries, updateEntry } from './service'

export const bibliographyRpc = {
	list: procedure({}, ({ ctx }) => listEntries(getDb(), ctx)),
	create: procedure({ input: createEntryInput }, ({ ctx, data }) =>
		createEntry(getDb(), ctx, data),
	),
	update: procedure({ input: updateEntryInput }, ({ ctx, data }) => {
		updateEntry(getDb(), ctx, data)
		return ok
	}),
	delete: procedure({ input: entryIdInput }, ({ ctx, data }) => {
		deleteEntry(getDb(), ctx, data)
		return ok
	}),
}
