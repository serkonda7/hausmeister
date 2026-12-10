// Kept apart from item-types/fields.ts (which creates ArkType Types when loaded) so URL parsing in the SPA's entry chunk can check dates without loading them.

export function isValidIsoDate(s: string): boolean {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
	if (!match) return false
	const [y, mo, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
	const date = new Date(Date.UTC(y, mo - 1, d))
	return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
}
