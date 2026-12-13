// What a scanned or typed code resolves to (scan page, quick add).
import type { ItemListRow } from '../items/types'

export type CodeLookup =
	/** A label (short code) of an item or a location the caller can see. */
	| { kind: 'item'; id: string }
	| { kind: 'location'; id: string }
	/** Visible matches for a book, with its normalized ISBN-13. */
	| { kind: 'matches'; code: string; isbn: string; items: ItemListRow[] }

export type LabelEntry = {
	kind: 'item' | 'location'
	id: string
	name: string
	shortCode: string
	/** Type name (items) or the parent path (locations), for the small print. */
	context: string
}

export type LabelSheet = { origin: string; labels: LabelEntry[] }
