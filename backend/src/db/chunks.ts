/** `list` in pieces small enough to bind as SQL parameters. */
export function* chunks<T>(list: readonly T[], size = 400): Generator<T[]> {
	for (let i = 0; i < list.length; i += size) yield list.slice(i, i + size)
}
