type Widths = Record<string, number>

function readWidths(key: string): Widths {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
		if (
			saved &&
			typeof saved === 'object' &&
			!Array.isArray(saved) &&
			Object.values(saved).every((width) => Number.isFinite(width) && width > 0)
		)
			return saved as Widths
	} catch {
		// Storage may be unavailable or contain invalid JSON.
	}
	return {}
}

export function persistedTableWidths(table: string) {
	const key = `hm.columnWidths.${table}`
	return {
		resizableColumns: true,
		columnWidths: readWidths(key),
		onColumnWidthsChange(widths: Widths) {
			try {
				if (Object.keys(widths).length) localStorage.setItem(key, JSON.stringify(widths))
				else localStorage.removeItem(key)
			} catch {
				// Resizing still works when storage is disabled or full.
			}
		},
	}
}
