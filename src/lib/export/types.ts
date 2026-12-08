// Export archive (GET /api/v1/export): shared constants and shapes.
// The layout is defined in src/server/export/build.ts (PATHS in paths.ts).
// Bump EXPORT_FORMAT_VERSION whenever a file or field changes meaning, and note it here:
//  - 3 (v1.2): json/item-relations.json, counts.relations. Date fields may carry `warranty: true`. Starter spare parts lost the `fits` attribute (now relations).
//  - 2 (v1.1): loans, contacts, transfers, stock-moves JSON, tabellen/ausleihen.csv, matching counts and tables.loans.
//  - 1 (MVP): first format.
// Never exported: `accounts` columns (password hashes), sessions, passkeys, verifications, invites, jobs, notifications, users.auth_email, users.email_verified, users.image.

export const EXPORT_FORMAT = 'hausmeister-export'
export const EXPORT_FORMAT_VERSION = 3
export const EXPORT_URL = '/api/v1/export'

export type ExportScopeName = 'all' | 'own_and_household'

export type ExportPhase = 'data' | 'files' | 'tables' | 'finishing'

export type ExportProgress = {
	startedAt: Date
	phase: ExportPhase
	bytesWritten: number
	filesDone: number
	filesTotal: number
}

export type ExportCounts = {
	items: number
	itemTypes: number
	locations: number
	tags: number
	attachments: number
	files: number
	missingFiles: number
	events: number
	grants: number
	users: number
	groups: number
	loans: number
	contacts: number
	transfers: number
	stockMoves: number
	relations: number
}

/** What /admin/export shows before and while an export runs. */
export type ExportInfo = {
	scope: ExportScopeName
	estimate: { items: number; attachments: number; fileBytes: number }
	active: ExportProgress | null
	last: { finishedAt: Date; completed: boolean; bytes: number } | null
}
