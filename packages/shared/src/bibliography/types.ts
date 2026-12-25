// Answers of the bibliography procedures (backend/src/bibliography).
import type { SiteCategory } from '../sites/constants'
import type { CitedWork } from './citation'
import type { DocumentSummary } from './document'

export type EntryRow = CitedWork & {
	id: string
	version: number
	url: string | null
	/** The copy in the inventory; null also when the caller cannot see it. */
	item: { id: string; name: string } | null
	canEdit: boolean
	/** The scanned copy. */
	document: DocumentSummary | null
	/** The sites citing it that the caller can see. */
	sites: { id: string; name: string; category: SiteCategory }[]
}
