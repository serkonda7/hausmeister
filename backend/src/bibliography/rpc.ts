// Procedures for the bibliography. Logic and permission checks: ./service.ts and
// ./documents.ts (the scanned copies; their files: ./files.ts).
import {
	createEntryInput,
	documentIdInput,
	entryIdInput,
	setPageCheckedInput,
	updateEntryInput,
	updatePageInput,
} from 'shared/src/bibliography/inputs'
import { getDb } from '../db/client'
import { ok, procedure } from '../rpc/procedure'
import {
	deleteDocument,
	finishReview,
	getDocument,
	retryDocument,
	setPageChecked,
	updatePage,
} from './documents'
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
	/** An entry with its scanned copy. */
	document: procedure({ input: entryIdInput }, ({ ctx, data }) =>
		getDocument(getDb(), ctx, data),
	),
	retryDocument: procedure({ input: documentIdInput }, ({ ctx, data }) => {
		retryDocument(getDb(), ctx, data)
		return ok
	}),
	updatePage: procedure({ input: updatePageInput }, ({ ctx, data }) => {
		updatePage(getDb(), ctx, data)
		return ok
	}),
	setPageChecked: procedure({ input: setPageCheckedInput }, ({ ctx, data }) => {
		setPageChecked(getDb(), ctx, data)
		return ok
	}),
	finishReview: procedure({ input: documentIdInput }, ({ ctx, data }) => {
		finishReview(getDb(), ctx, data)
		return ok
	}),
	deleteDocument: procedure({ input: documentIdInput }, ({ ctx, data }) => {
		deleteDocument(getDb(), ctx, data)
		return ok
	}),
}
