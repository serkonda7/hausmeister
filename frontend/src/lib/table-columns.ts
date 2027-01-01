// Which columns of a table are shown and in what order, remembered on this device.
import { createSignal } from 'solid-js'

type Column = { key: string; toggleable?: boolean; defaultVisible?: boolean }
/** Keys; an empty order is the default one, and without `hidden` the defaults are shown. */
type Setup = { order: string[]; hidden?: string[] }

const isKeys = (raw: unknown): raw is string[] =>
	Array.isArray(raw) && raw.every((key) => typeof key === 'string')

function readSetup(storageKey: string): Setup {
	try {
		const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
		return {
			order: isKeys(saved?.order) ? saved.order : [],
			hidden: isKeys(saved?.hidden) ? saved.hidden : undefined,
		}
	} catch {
		// Storage may be unavailable or contain invalid JSON.
		return { order: [] }
	}
}

const sameKeys = (a: readonly string[], b: readonly string[]) =>
	a.length === b.length && a.every((key, i) => key === b[i])

/** `order`, with the keys it lacks put back behind the one they followed in `before`. */
export function keepMissing(order: readonly string[], before: readonly string[]): string[] {
	const out = [...order]
	for (const [i, key] of before.entries()) {
		if (out.includes(key)) continue
		out.splice(i ? out.indexOf(before[i - 1]!) + 1 : 0, 0, key)
	}
	return out
}

/**
 * The props of a table with a column customizer. `columns` may leave some of `all` out for
 * now: those keep their place and whether they are shown.
 */
export function persistedTableColumns(
	table: string,
	all: readonly Column[],
	columns: () => readonly { key: string }[],
) {
	const storageKey = `hm.columns.${table}`
	const [setup, setSetup] = createSignal(readSetup(storageKey))
	const keys = all.map((c) => c.key)
	const defaultHidden = all.filter((c) => c.defaultVisible === false).map((c) => c.key)
	const hidden = () => setup().hidden ?? defaultHidden
	const order = () => keepMissing(setup().order, keys)
	const isPresent = (key: string) => columns().some((c) => c.key === key)

	function save(next: Setup) {
		setSetup(next)
		try {
			if (next.order.length || next.hidden)
				localStorage.setItem(storageKey, JSON.stringify(next))
			else localStorage.removeItem(storageKey)
		} catch {
			// The setup then lasts until the page is left.
		}
	}

	return {
		showColumnCustomizer: true,
		visibleColumns: () => keys.filter((key) => !hidden().includes(key)),
		onVisibleColumnsChange(visible: string[]) {
			const next = all
				.filter((c) => c.toggleable !== false)
				.map((c) => c.key)
				.filter((key) => (isPresent(key) ? !visible.includes(key) : hidden().includes(key)))
			save({ ...setup(), hidden: sameKeys(next, defaultHidden) ? undefined : next })
		},
		columnOrder: () => order().filter(isPresent),
		onColumnOrderChange(next: string[]) {
			const isDefault = sameKeys(next, keys.filter(isPresent))
			save({ ...setup(), order: isDefault ? [] : keepMissing(next, order()) })
		},
	}
}
