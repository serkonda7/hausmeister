// Public links to one item or site, for people without an account.
//
// The link carries a random token, of which only the SHA-256 is stored, so it is shown exactly once.
// Every request checks the link again (expiry, revocation, and the creator's right to share: authz/shares.ts).
// Unknown, expired, revoked and suspended links all get the same answer.
// Who may create, list and revoke: `manage` on the target.
import { hashPassword, verifyPassword } from 'better-auth/crypto'
import { and, asc, desc, eq, gt, lte } from 'drizzle-orm'
import { isoDayInBerlin } from 'shared/src/format'
import { attributeHref, formatAttributeValue, splitAttributes } from 'shared/src/item-types/display'
import { ratingsOf } from 'shared/src/item-types/fields'
import { addDays } from 'shared/src/reminders'
import { SHARE_MAX_DAYS } from 'shared/src/shares/constants'
import {
	type CreateShareInput,
	createShareInput,
	shareIdInput,
	shareTargetInput,
} from 'shared/src/shares/inputs'
import type {
	SharedContent,
	SharedField,
	SharedItem,
	SharedSite,
	ShareLinkRow,
	ShareTarget,
} from 'shared/src/shares/types'
import type { AuthCtx } from '../authz/ctx'
import { loadSharedTarget, requireShareTarget, type SharedTarget } from '../authz/shares'
import type { AppDb, DbOrTx } from '../db/client'
import {
	attachments,
	type Item,
	itemTypes,
	type ShareLink,
	shareLinks,
	type Site,
	sitePhotos,
	users,
} from '../db/schema'
import { hashToken, randomToken } from '../encoding'
import { recordEvent } from '../history/record'
import { effectiveFieldsForType } from '../item-types/service'
import { ItemsError, parseInput } from '../items/errors'
import { berlinTime } from '../jobs/schedule'
import { sitePartList } from '../sites/parts'
import { photoRow, sitePhotoList } from '../sites/photos'
import { publicSourceList } from '../sites/sources'

const shareNotFound = () => new ItemsError(404, 'SHARE_NOT_FOUND')

const targetOf = (link: ShareLink): ShareTarget =>
	link.itemId ? { kind: 'item', id: link.itemId } : { kind: 'site', id: link.siteId! }

const targetWhere = (t: ShareTarget) =>
	eq(t.kind === 'item' ? shareLinks.itemId : shareLinks.siteId, t.id)

// --- Managing links -----------------------------------------------------------

function record(
	tx: DbOrTx,
	ctx: AuthCtx,
	action: 'share_created' | 'share_revoked',
	link: ShareLink,
) {
	const diff = {
		shareId: link.id,
		expiresAt: link.expiresAt.toISOString(),
		locked: link.passwordHash !== null,
	}
	if (link.itemId) {
		recordEvent(tx, {
			actorId: ctx.userId,
			action: `item.${action}`,
			itemId: link.itemId,
			diff,
		})
	} else {
		recordEvent(tx, {
			actorId: ctx.userId,
			action: `site.${action}`,
			diff: { ...diff, siteId: link.siteId },
		})
	}
}

/** Returns the URL; it is never retrievable again. */
export async function createShare(
	db: AppDb,
	ctx: AuthCtx,
	raw: CreateShareInput,
	origin: string,
	now = new Date(),
): Promise<{ id: string; url: string }> {
	const input = parseInput(createShareInput, raw)
	const today = isoDayInBerlin(now)
	if (input.expiresOn < today || input.expiresOn > addDays(today, SHARE_MAX_DAYS)) {
		throw new ItemsError(422, 'SHARE_EXPIRY_INVALID')
	}
	requireShareTarget(db, ctx, input.target)
	const passwordHash = input.password ? await hashPassword(input.password) : null
	const token = randomToken(32)
	const { kind, id } = input.target
	return db.transaction((tx) => {
		// Again: it may have changed while the password was hashed.
		requireShareTarget(tx, ctx, input.target)
		// Expired links open nothing and are listed nowhere.
		tx.delete(shareLinks).where(lte(shareLinks.expiresAt, now)).run()
		const link = tx
			.insert(shareLinks)
			.values({
				tokenHash: hashToken(token),
				itemId: kind === 'item' ? id : null,
				siteId: kind === 'site' ? id : null,
				showDetails: kind === 'item' && (input.showDetails ?? false),
				passwordHash,
				expiresAt: berlinTime(addDays(input.expiresOn, 1), 0),
				createdBy: ctx.userId,
			})
			.returning()
			.get()
		record(tx, ctx, 'share_created', link)
		return { id: link.id, url: `${origin}/share/${token}` }
	})
}

/** The unexpired links of one item or site, newest first. */
export function listShares(
	db: AppDb,
	ctx: AuthCtx,
	raw: ShareTarget,
	now = new Date(),
): ShareLinkRow[] {
	const target = parseInput(shareTargetInput, raw)
	requireShareTarget(db, ctx, target)
	return db
		.select({ link: shareLinks, createdByName: users.displayName })
		.from(shareLinks)
		.innerJoin(users, eq(users.id, shareLinks.createdBy))
		.where(and(targetWhere(target), gt(shareLinks.expiresAt, now)))
		.orderBy(desc(shareLinks.createdAt), desc(shareLinks.id))
		.all()
		.map(({ link, createdByName }) => ({
			id: link.id,
			createdAt: link.createdAt,
			expiresAt: link.expiresAt,
			createdByName,
			hasPassword: link.passwordHash !== null,
			showDetails: link.showDetails,
			active: loadSharedTarget(db, link) !== null,
		}))
}

/** Anyone who manages the target may revoke any of its links. */
export function revokeShare(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const { id } = parseInput(shareIdInput, raw)
	db.transaction((tx) => {
		const link = tx.select().from(shareLinks).where(eq(shareLinks.id, id)).get()
		if (!link) throw shareNotFound()
		requireShareTarget(tx, ctx, targetOf(link))
		tx.delete(shareLinks).where(eq(shareLinks.id, id)).run()
		record(tx, ctx, 'share_revoked', link)
	})
}

// --- Opening a link (anonymous) ---------------------------------------------------

export type OpenLink = { link: ShareLink; target: SharedTarget }

/** The working link with this token, or null for every other case. The caller still checks the password. */
export function findShare(db: DbOrTx, token: string, now = new Date()): OpenLink | null {
	if (!token || token.length > 100) return null
	const link = db
		.select()
		.from(shareLinks)
		.where(and(eq(shareLinks.tokenHash, hashToken(token)), gt(shareLinks.expiresAt, now)))
		.get()
	const target = link && loadSharedTarget(db, link)
	return link && target ? { link, target } : null
}

export const checkSharePassword = (link: ShareLink, password: string): Promise<boolean> =>
	link.passwordHash === null
		? Promise.resolve(true)
		: verifyPassword({ hash: link.passwordHash, password })

/** Attributes as text. People, other items and fields the type no longer shows are left out. */
function sharedFields(db: DbOrTx, item: Item): SharedField[] {
	const out: SharedField[] = []
	const { active } = splitAttributes(
		effectiveFieldsForType(db, item.typeId),
		item.attributes ?? {},
	)
	for (const { field, label, value } of active) {
		if (!field || field.kind === 'user' || field.kind === 'item') continue
		const text =
			field.kind === 'rating'
				? ratingsOf(value)
						.map((r) => `${r.score}/5`)
						.join(', ')
				: formatAttributeValue(field, value)
		if (!text) continue
		out.push({ label, text, href: attributeHref(field, value) })
	}
	return out
}

function sharedItem(db: DbOrTx, link: ShareLink, item: Item): SharedItem {
	const type = db
		.select({ name: itemTypes.name })
		.from(itemTypes)
		.where(eq(itemTypes.id, item.typeId))
		.get()
	const photos = db
		.select({ id: attachments.id })
		.from(attachments)
		.where(and(eq(attachments.itemId, item.id), eq(attachments.kind, 'photo')))
		.orderBy(asc(attachments.sort), asc(attachments.createdAt))
		.all()
	return {
		kind: 'item',
		name: item.name,
		typeName: type?.name ?? '',
		description: item.description,
		details: link.showDetails
			? { condition: item.condition, fields: sharedFields(db, item) }
			: null,
		photoIds: photos.map((p) => p.id),
	}
}

/** Field by field: `security` must not get out. */
function sharedSite(db: DbOrTx, s: Site): SharedSite {
	return {
		kind: 'site',
		name: s.name,
		aliases: s.aliases,
		category: s.category,
		lat: s.lat,
		lng: s.lng,
		condition: s.condition,
		access: s.access,
		accessNote: s.accessNote,
		heritage: s.heritage,
		usage: s.usage,
		hazards: s.hazards,
		hazardNote: s.hazardNote,
		checkedOn: s.checkedOn,
		built: s.built,
		usedUntil: s.usedUntil,
		facts: s.facts,
		timeline: s.timeline,
		summary: s.summary,
		article: s.article,
		unconfirmed: s.unconfirmed,
		photos: sitePhotoList(db, s.id).map(photoRow),
		parts: sitePartList(db, s.id),
		sources: publicSourceList(db, s.id),
	}
}

/** Everything the public page shows. Only for a link whose password, if any, was checked. */
export function sharedContent(db: DbOrTx, { link, target }: OpenLink): SharedContent {
	const shown =
		target.kind === 'item' ? sharedItem(db, link, target.item) : sharedSite(db, target.site)
	return { ...shown, expiresAt: link.expiresAt }
}

/** A photo of the link's own item or site; receipts and other files are never reachable. */
export function sharedPhoto(
	db: DbOrTx,
	{ target }: OpenLink,
	photoId: string,
): { id: string; sha256: string; mime: string } | null {
	const row =
		target.kind === 'item'
			? db
					.select({
						id: attachments.id,
						sha256: attachments.sha256,
						mime: attachments.mime,
					})
					.from(attachments)
					.where(
						and(
							eq(attachments.id, photoId),
							eq(attachments.itemId, target.item.id),
							eq(attachments.kind, 'photo'),
						),
					)
					.get()
			: db
					.select({
						id: sitePhotos.id,
						sha256: sitePhotos.sha256,
						mime: sitePhotos.mime,
					})
					.from(sitePhotos)
					.where(and(eq(sitePhotos.id, photoId), eq(sitePhotos.siteId, target.site.id)))
					.get()
	return row ?? null
}
