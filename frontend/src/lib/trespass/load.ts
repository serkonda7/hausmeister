import type { QueryClient } from '@tanstack/solid-query'
import { bibliographyQuery } from '~/lib/bibliography/queries'
import { sitesQuery } from '~/lib/sites/queries'

/** Loads sites and sources together. Never fails: the page shows the error of either beside the other. */
export async function loadTrespass(qc: QueryClient) {
	await Promise.allSettled([
		qc.ensureQueryData(sitesQuery()),
		qc.ensureQueryData(bibliographyQuery()),
	])
}
