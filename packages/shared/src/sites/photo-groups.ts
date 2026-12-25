// The order in which the photos of a site are shown: by group, the groups in the
// order of their first photo. Photos without a group form a block of their own.
export type PhotoGroup<T> = { group: string | null; photos: T[] }

/** `photos` come in `sort` order. */
export function groupPhotos<T extends { group?: string | null }>(photos: T[]): PhotoGroup<T>[] {
	const groups = new Map<string | null, T[]>()
	for (const photo of photos) {
		const group = photo.group ?? null
		const list = groups.get(group)
		if (list) list.push(photo)
		else groups.set(group, [photo])
	}
	return Array.from(groups, ([group, list]) => ({ group, photos: list }))
}
