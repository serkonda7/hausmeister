// Procedures for the bibliography. Logic and permission checks: ./service.ts and
// ./documents.ts (the scanned copies; their files: ./files.ts,
// their search: ./search-pages.ts).
import {
	createEntryInput,
	documentIdInput,
	entryIdInput,
	pageWordsInput,
	searchPagesInput,
	updateEntryInput,
	updatePageInput,
} from 'shared/src/bibliography/inputs'
import { getDb } from '../db/client'
import { ok, procedure } from '../rpc/procedure'
import {
	deleteDocument,
	deletePdf,
	getDocument,
	getPageWords,
	retryDocument,
	updatePage,
} from './documents'
import { searchPages } from './search-pages'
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
	/** The text of a page with the place of its words, to lay over the scan. */
	pageWords: procedure({ input: pageWordsInput }, ({ ctx, data }) =>
		getPageWords(getDb(), ctx, data),
	),
	/** Finds words in the text of the scanned pages. */
	searchPages: procedure({ input: searchPagesInput }, ({ ctx, data }) =>
		searchPages(getDb(), ctx, data),
	),
	retryDocument: procedure({ input: documentIdInput }, ({ ctx, data }) => {
		retryDocument(getDb(), ctx, data)
		return ok
	}),
	updatePage: procedure({ input: updatePageInput }, ({ ctx, data }) => {
		updatePage(getDb(), ctx, data)
		return ok
	}),
	deletePdf: procedure({ input: documentIdInput }, ({ ctx, data }) => {
		deletePdf(getDb(), ctx, data)
		return ok
	}),
	deleteDocument: procedure({ input: documentIdInput }, ({ ctx, data }) => {
		deleteDocument(getDb(), ctx, data)
		return ok
	}),
}
