// Turns a history entry's diff into German lines for the item page:
//   { label: "Ort", from: "Garage", to: "Keller" }
// plus a one-line summary for grant and attachment events. Pure.
import { formatCents, formatDate, formatIsoDay, formatNumber } from 'shared/src/format'
import { formatAttributeValue, formatUnknown } from 'shared/src/item-types/display'
import type { FieldDefinition } from 'shared/src/item-types/fields'
import {
	ITEM_STATUSES,
	type ItemStatus,
	STOCK_REASONS,
	type StockReason,
} from 'shared/src/items/constants'
import type { HistoryEntry, HistoryPage, JsonValue } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import {
	ITEM_RELATION_KINDS,
	type ItemRelationKind,
	relationRoleLabel,
} from 'shared/src/relations/types'
import { BASE_LABEL, type ItemBaseValues } from './form'
import { levelLabel, statusLabel, stockReasonLabel } from './labels'

export type HistoryLine = { key: string; label: string; from: string; to: string }
/**
 * `collapsed`: creation entries carry every initial value; the UI shows only
 * the summary (the name) and keeps the lines behind "Anfangswerte" (the event
 * itself still stores everything).
 */
export type FormattedEntry = {
	summary: string | null
	lines: HistoryLine[]
	collapsed: boolean
	/** Label of the collapsed lines (default "Anfangswerte (n)"). */
	detailsLabel?: string
}

export type HistoryContext = {
	names: HistoryPage['names']
	fields: readonly FieldDefinition[]
	typeName?: (id: string) => string | undefined
}

const NONE = '—'
const ATTR = 'attributes.'
/** Context keys that are not changes themselves. */
const SKIP = new Set([
	'reason',
	'removed',
	'converted',
	'principalId',
	'attachmentId',
	'kind',
	'originalName',
	'loanId',
	'transferId',
	'borrowerUserId',
	'borrowerName',
	'lentQuantity',
	'note',
	'relation',
	'direction',
	'relatedItemId',
	'portion',
	'portions',
])

const LOAN_ACTIONS = new Set([
	'item.lent',
	'item.returned',
	'item.loan_requested',
	'item.loan_approved',
	'item.loan_declined',
	'item.loan_cancelled',
])

type Change = { from: JsonValue | undefined; to: JsonValue | undefined }

const ATTACHMENT_KINDS: Record<string, () => string> = {
	photo: m.attachments_kind_photo,
	receipt: m.attachments_kind_receipt,
	manual: m.attachments_kind_manual,
	other: m.attachments_kind_other,
}
const attachmentKindLabel = (k: JsonValue | undefined) =>
	typeof k === 'string' ? (ATTACHMENT_KINDS[k]?.() ?? k) : NONE
const isChange = (v: unknown): v is Change =>
	!!v && typeof v === 'object' && !Array.isArray(v) && ('from' in v || 'to' in v)

const empty = (v: unknown) =>
	v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

function ownerName(
	ctx: HistoryContext,
	kind: JsonValue | undefined,
	id: JsonValue | undefined,
): string {
	if (kind === 'household' || (kind === undefined && empty(id))) return m.items_owner_household()
	if (typeof id !== 'string') return NONE
	return ctx.names.users[id] ?? m.items_owner_unknown()
}

type PortionDiff = { userId: string | null; quantity: number; minQuantity: number | null }

/** `item.stock_split`: one line for each portion that appeared, changed or went away. */
function splitLines(from: PortionDiff[], to: PortionDiff[], ctx: HistoryContext): HistoryLine[] {
	const text = (p: PortionDiff | undefined) => {
		if (!p) return NONE
		const quantity = formatNumber(p.quantity, 3)
		return p.minQuantity === null
			? quantity
			: m.item_history_split_portion({ quantity, min: formatNumber(p.minQuantity, 3) })
	}
	const before = new Map(from.map((p) => [p.userId, p]))
	const after = new Map(to.map((p) => [p.userId, p]))
	return Array.from(new Set([...before.keys(), ...after.keys()]), (id) => ({
		key: `portion.${id ?? 'shared'}`,
		label: portionName(id, ctx),
		from: text(before.get(id)),
		to: text(after.get(id)),
	})).filter((l) => l.from !== l.to)
}

const portionName = (id: JsonValue | undefined, ctx: HistoryContext) =>
	typeof id === 'string'
		? (ctx.names.users[id] ?? m.items_owner_unknown())
		: m.stock_portion_shared()

function labelFor(key: string, ctx: HistoryContext): string {
	if (key.startsWith(ATTR)) {
		const k = key.slice(ATTR.length)
		return ctx.fields.find((f) => f.key === k)?.label ?? k
	}
	if (key in BASE_LABEL) return BASE_LABEL[key as keyof ItemBaseValues]()
	switch (key) {
		case 'priceCents':
			return m.item_field_price()
		case 'currency':
			return m.item_history_currency()
		case 'typeId':
			return m.item_field_type()
		case 'owner':
			return m.item_field_owner()
		case 'visibility':
			return m.item_field_visibility()
		case 'locationId':
			return m.item_field_location()
		case 'containerItemId':
			return m.item_field_container()
		case 'status':
			return m.item_field_status()
		case 'shortCode':
			return m.item_short_code()
		case 'level':
			return m.item_share_level()
		case 'dueOn':
			return m.loans_due_label()
		default:
			return key
	}
}

function formatHistoryValue(key: string, v: JsonValue | undefined, ctx: HistoryContext) {
	if (empty(v)) return NONE
	if (key.startsWith(ATTR)) {
		const field = ctx.fields.find((f) => f.key === key.slice(ATTR.length))
		const text = field
			? formatAttributeValue(field, v, {
					userName: (id) => ctx.names.users[id],
					itemName: (id) => ctx.names.items[id],
				})
			: formatUnknown(v)
		return text || NONE
	}
	switch (key) {
		case 'status':
			return (ITEM_STATUSES as readonly string[]).includes(String(v))
				? statusLabel(v as ItemStatus)
				: String(v)
		case 'visibility':
			return v === 'private'
				? m.item_visibility_private_short()
				: m.item_visibility_household_short()
		case 'priceCents':
			return typeof v === 'number' ? formatCents(v) : formatUnknown(v)
		case 'acquiredOn':
			return typeof v === 'string' ? formatIsoDay(v) : formatUnknown(v)
		case 'dueOn':
			return typeof v === 'string' ? formatIsoDay(v) : formatUnknown(v)
		case 'locationId':
			return typeof v === 'string'
				? (ctx.names.locations[v] ?? m.item_history_hidden_location())
				: NONE
		case 'containerItemId':
			return typeof v === 'string' ? (ctx.names.items[v] ?? m.items_hidden_container()) : NONE
		case 'typeId':
			return typeof v === 'string'
				? (ctx.typeName?.(v) ?? m.item_history_unknown_type())
				: NONE
		case 'level':
			return ['view', 'use', 'edit', 'manage'].includes(String(v))
				? levelLabel(v as 'view' | 'use' | 'edit' | 'manage')
				: String(v)
		default:
			return formatUnknown(v) || NONE
	}
}

/** Flattens `attributes: { k: {from,to} }` (type migrations) into `attributes.k`. */
function changes(diff: Record<string, JsonValue>): [string, Change][] {
	const out: [string, Change][] = []
	for (const [k, v] of Object.entries(diff)) {
		if (SKIP.has(k)) continue
		if (k === 'attributes' && v && typeof v === 'object' && !Array.isArray(v) && !isChange(v)) {
			for (const [ak, av] of Object.entries(v))
				if (isChange(av)) out.push([`${ATTR}${ak}`, av])
			continue
		}
		if (isChange(v)) out.push([k, v])
	}
	return out
}

export function formatHistoryEntry(e: HistoryEntry, ctx: HistoryContext): FormattedEntry {
	const d = e.diff as Record<string, JsonValue>
	let summary: string | null = null
	if (e.action === 'item.grant_set' || e.action === 'item.grant_removed') {
		const id = typeof d.principalId === 'string' ? d.principalId : ''
		const name = ctx.names.users[id] ?? m.items_owner_unknown()
		summary = m.item_history_grant({ name })
	} else if (e.action === 'attachment.added' || e.action === 'attachment.removed') {
		summary = typeof d.originalName === 'string' && d.originalName ? d.originalName : null
	} else if (e.action === 'attachment.kind_changed') {
		const k = isChange(d.kind) ? d.kind : { from: undefined, to: undefined }
		summary = m.item_history_attachment_kind({
			name: typeof d.originalName === 'string' ? d.originalName : '',
			from: attachmentKindLabel(k.from),
			to: attachmentKindLabel(k.to),
		})
	} else if (LOAN_ACTIONS.has(e.action)) {
		const who =
			typeof d.borrowerUserId === 'string'
				? (ctx.names.users[d.borrowerUserId] ?? m.items_owner_unknown())
				: typeof d.borrowerName === 'string'
					? d.borrowerName
					: null
		const parts = [
			who,
			typeof d.lentQuantity === 'number' ? formatNumber(d.lentQuantity, 3) : null,
			typeof d.dueOn === 'string' ? m.loans_due({ date: formatIsoDay(d.dueOn) }) : null,
		]
		summary = parts.filter(Boolean).join(' · ') || null
	} else if (e.action === 'item.stock_adjusted') {
		const r = (STOCK_REASONS as readonly string[]).includes(String(d.reason))
			? stockReasonLabel(d.reason as StockReason)
			: null
		const note = typeof d.note === 'string' && d.note ? d.note : null
		const whose = d.portion === undefined ? null : portionName(d.portion, ctx)
		summary = [whose, [r, note].filter(Boolean).join(': ')].filter(Boolean).join(' · ') || null
	} else if (e.action === 'item.relation_added' || e.action === 'item.relation_removed') {
		const kind = (ITEM_RELATION_KINDS as readonly string[]).includes(String(d.relation))
			? (d.relation as ItemRelationKind)
			: null
		const id = typeof d.relatedItemId === 'string' ? d.relatedItemId : ''
		const name = ctx.names.items[id] ?? m.field_unknown_item()
		summary = kind
			? m.item_history_relation({
					role: relationRoleLabel(kind, d.direction === 'in' ? 'in' : 'out'),
					name,
				})
			: name
	} else if (e.action === 'item.share_created' || e.action === 'item.share_revoked') {
		summary = [
			typeof d.expiresAt === 'string'
				? m.share_until({ date: formatDate(Date.parse(d.expiresAt) - 1) })
				: null,
			d.locked === true ? m.share_with_password() : null,
		]
			.filter(Boolean)
			.join(' · ')
	} else if (d.reason === 'location_deleted') summary = m.item_history_reason_location_deleted()
	else if (d.reason === 'container_deleted') summary = m.item_history_reason_container_deleted()
	else if (d.reason === 'transfer') summary = m.item_history_reason_transfer()
	else if (d.reason === 'transfer_forced') summary = m.item_history_reason_transfer_forced()

	const list = changes(d)
	const owner = list.filter(([k]) => k === 'ownerKind' || k === 'ownerId')
	const lines: HistoryLine[] = []
	if (owner.length) {
		const kind = Object.fromEntries(owner).ownerKind as Change | undefined
		const oid = Object.fromEntries(owner).ownerId as Change | undefined
		lines.push({
			key: 'owner',
			label: labelFor('owner', ctx),
			from: ownerName(ctx, kind?.from, oid?.from),
			to: ownerName(ctx, kind?.to, oid?.to),
		})
	}
	if (e.action === 'item.stock_split' && isChange(d.portions)) {
		const from = (d.portions.from ?? []) as PortionDiff[]
		const to = (d.portions.to ?? []) as PortionDiff[]
		if (!from.length) summary = m.item_history_split_started()
		else if (!to.length) summary = m.item_history_split_ended()
		lines.push(...splitLines(from, to, ctx))
	}
	for (const [k, c] of list) {
		if (k === 'ownerKind' || k === 'ownerId') continue
		lines.push({
			key: k,
			label: labelFor(k, ctx),
			from: formatHistoryValue(k, c.from, ctx),
			to: formatHistoryValue(k, c.to, ctx),
		})
	}
	if (e.action === 'item.created') {
		const name = lines.find((l) => l.key === 'name')
		return {
			summary: name?.to || summary,
			lines: lines.filter((l) => l.key !== 'name'),
			collapsed: true,
		}
	}
	return { summary, lines, collapsed: false }
}

const FILE_ACTIONS = new Set(['attachment.added', 'attachment.removed'])

/**
 * Uploading twenty photos at once writes twenty `attachment.added` events.
 * Consecutive file events of the same kind by the same person within
 * `windowMs` become one entry ("20 Dateien"), with the file names collapsed.
 * Input and output are newest first.
 */
export function groupFileRuns<T extends { e: HistoryEntry; f: FormattedEntry }>(
	list: readonly T[],
	windowMs = 10 * 60_000,
): T[] {
	const out: T[] = []
	let i = 0
	while (i < list.length) {
		const first = list[i]!
		let j = i + 1
		if (FILE_ACTIONS.has(first.e.action)) {
			const at = (x: T) => new Date(x.e.at).getTime()
			while (
				j < list.length &&
				list[j]!.e.action === first.e.action &&
				(list[j]!.e.actor?.id ?? null) === (first.e.actor?.id ?? null) &&
				at(first) - at(list[j]!) <= windowMs
			)
				j++
		}
		const run = list.slice(i, j)
		if (run.length < 2) out.push(first)
		else
			out.push({
				...first,
				f: {
					summary: m.item_history_files({ count: run.length }),
					lines: run.map((x) => ({
						key: x.e.id,
						label: m.item_history_file(),
						from: '',
						to: x.f.summary ?? '',
					})),
					collapsed: true,
					detailsLabel: m.item_history_file_names(),
				},
			})
		i = j
	}
	return out
}
