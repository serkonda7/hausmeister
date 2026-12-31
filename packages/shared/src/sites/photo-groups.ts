// The order in which the photos of a site are shown: by group, the groups in the
// order of their first photo. Photos without a group form a block of their own.
export type PhotoGroups<T> = {
	groups: Map<string | null, T[]>
	shown: T[]
	indexById: Map<string, number>
}

/** `photos` come in `sort` order. */
export function groupPhotos<T extends { id: string; group?: string | null }>(
	photos: T[],
): PhotoGroups<T> {
	const groups = new Map<string | null, T[]>()
	for (const photo of photos) {
		const group = photo.group ?? null
		const list = groups.get(group)
		if (list) list.push(photo)
		else groups.set(group, [photo])
	}
	const shown: T[] = []
	const indexById = new Map<string, number>()
	for (const list of groups.values()) {
		for (const photo of list) {
			indexById.set(photo.id, shown.length)
			shown.push(photo)
		}
	}
	return { groups, shown, indexById }
}
