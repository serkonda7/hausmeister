// Fills the local dev database with an example household in German: users,
// locations, tags, items, photos, stock movements, loans, transfers, relations,
// notifications, a little history, a few historic sites and their bibliography
// (two of its entries with a scan). Uses the real item service so the
// search index, events and short codes stay consistent with the app.
//
//   bun run seed-dev-data               # from backend/
//   bun run --cwd backend seed-dev-data # from the repo root
//
// Idempotent: a `dev_data.seeded` event marks an already filled database; a
// second run does nothing. Pass --force to add another set of examples.
// The admin password is reset to the dev-only value below; newly created
// sample accounts use DEV_PASSWORD.
//
// This is a dev-only helper: it must never be part of the production image.
import { hashPassword } from 'better-auth/crypto'
import { eq } from 'drizzle-orm'
import type { LocationKind } from 'shared/src/items/constants'
import type { CreateItemInput } from 'shared/src/items/inputs'
import { ADMIN_RIGHTS } from 'shared/src/roles/rights'
import { shapeAnchor, type SiteShape, type SiteShapeKind } from 'shared/src/sites/shape'
import sharp from 'sharp'
import { uploadAttachment } from '../src/attachments/service'
import { getBlobStore } from '../src/attachments/storage'
import { createUserWithPassword, loadAuthCtx, storePasswordHash } from '../src/auth/users'
import type { AuthCtx } from '../src/authz/ctx'
import { enqueueFolder } from '../src/bibliography/documents'
import { ensurePageIndex } from '../src/bibliography/page-index'
import { createEntry } from '../src/bibliography/service'
import { type AppDb, closeDatabase, openDatabase } from '../src/db/client'
import {
	bibliographyDocuments,
	bibliographyFigures,
	bibliographyPages,
	contacts,
	events,
	itemRelations,
	itemTypes,
	loans,
	locations,
	notifications,
	siteSources,
	stockMoves,
	tags,
	transfers,
	users,
} from '../src/db/schema'
import { getEnv } from '../src/env'
import { recordEvent } from '../src/history/record'
import { syncBuiltinTypes } from '../src/item-types/builtin'
import { getItemType, updateItemType } from '../src/item-types/service'
import { createItem, getItem, updateItem } from '../src/items/service'
import { createLocation } from '../src/locations/service'
import { addPart } from '../src/sites/parts'
import { updatePhoto, uploadSitePhoto } from '../src/sites/photos'
import { createSite, linkItem, updateSite } from '../src/sites/service'
import { addSource } from '../src/sites/sources'
import { sampleItemTypes } from './sample-item-types'
import { type SampleScan, sampleScan } from './sample-scan'

/** A part drawn as a line or area, from pairs of latitude and longitude. */
function drawn(kind: SiteShapeKind, points: [number, number][]) {
	const shape: SiteShape = { kind, points: points.map(([lat, lng]) => ({ lat, lng })) }
	return { ...shapeAnchor(shape), shape }
}

const DEV_ADMIN_PASSWORD = 'admin'
const DEV_PASSWORD = 'hausmeister-dev'
const SEEDED_ACTION = 'dev_data.seeded'
const DAY_MS = 24 * 60 * 60 * 1000
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS)
const isoInDays = (days: number) => inDays(days).toISOString().slice(0, 10)
const uuid = () => Bun.randomUUIDv7()

type SeedItem = { key: string; type: string; input: Omit<CreateItemInput, 'typeId'> }

type UserRef = { id: string; username: string; displayName: string; role: string }

async function seed(db: AppDb, force: boolean) {
	const marker = db
		.select({ id: events.id })
		.from(events)
		.where(eq(events.action, SEEDED_ACTION))
		.get()
	if (marker && !force) {
		console.log(`seed-dev-data: already seeded. Pass --force to add another set of examples.`)
		return
	}

	// --- People ---------------------------------------------------------------
	let admin = db.select().from(users).where(eq(users.username, 'admin')).get()
	if (!admin) {
		admin = await createUserWithPassword(db, {
			username: 'admin',
			displayName: 'Administrator',
			role: 'admin',
			password: DEV_PASSWORD,
		})
	}
	// This dev-only password deliberately bypasses the normal minimum length.
	storePasswordHash(db, admin.id, await hashPassword(DEV_ADMIN_PASSWORD))

	const people: UserRef[] = [admin]
	for (const p of [
		{ username: 'max', displayName: 'Max Mustermann', role: 'member' },
		{ username: 'anna', displayName: 'Anna Mustermann', role: 'member' },
		{ username: 'gast', displayName: 'Gast', role: 'guest' },
	]) {
		const existing = db.select().from(users).where(eq(users.username, p.username)).get()
		people.push(
			existing ??
				(await createUserWithPassword(db, {
					...p,
					password: DEV_PASSWORD,
					locale: 'de-DE',
				})),
		)
	}
	const [adminUser, max, anna, gast] = people as [UserRef, UserRef, UserRef, UserRef]
	const ctx: AuthCtx = { userId: adminUser.id, admin: true, rights: ADMIN_RIGHTS }

	// --- Catalog: locations and tags -----------------------------------------
	const ensureLocation = (name: string, kind: LocationKind, parentId: string | null) => {
		const existing = db
			.select({ id: locations.id })
			.from(locations)
			.where(eq(locations.name, name))
			.get()
		if (existing) return existing.id
		return createLocation(db, ctx, { name, kind, parentId }).id
	}
	const upstairs = ensureLocation('OG', 'floor', null)
	const maxRoom = ensureLocation('Zimmer Max', 'room', upstairs)
	const annaRoom = ensureLocation('Zimmer Anna', 'room', upstairs)
	const wardrobe = ensureLocation('Kleiderschrank', 'furniture', annaRoom)
	const attic = ensureLocation('Dachboden', 'other', upstairs)
	const basement = ensureLocation('Keller', 'floor', null)
	const workbench = ensureLocation('Werkbank', 'furniture', basement)
	const kitchen = ensureLocation('Küche', 'room', null)
	const pantry = ensureLocation('Vorratsschrank', 'furniture', kitchen)
	const garage = ensureLocation('Garage', 'room', null)

	const tagColors: Record<string, string> = {
		wichtig: '#c92a2a',
		Handwerk: '#e8590c',
		Elektronik: '#1c7ed6',
		Bücher: '#7048e8',
		Kleidung: '#c2255c',
		Vorrat: '#2f9e44',
		Küche: '#f08c00',
		Kinder: '#ae3ec9',
		Winter: '#495057',
		Sommer: '#f59f00',
		'selten genutzt': '#868e96',
		Reparatur: '#d9480f',
	}
	const tagNames = Object.keys(tagColors)
	for (const [name, color] of Object.entries(tagColors)) {
		const tag = db.select({ id: tags.id }).from(tags).where(eq(tags.name, name)).get()
		if (!tag) db.insert(tags).values({ id: uuid(), name, color }).run()
	}

	syncBuiltinTypes(db)
	for (const type of sampleItemTypes) {
		const existing = db
			.select({ id: itemTypes.id })
			.from(itemTypes)
			.where(eq(itemTypes.name, type.name))
			.get()
		if (!existing)
			db.insert(itemTypes)
				.values({ ...type, createdBy: adminUser.id })
				.run()
	}

	const typeId = (name: string) => {
		const row = db
			.select({ id: itemTypes.id })
			.from(itemTypes)
			.where(eq(itemTypes.name, name))
			.get()
		if (!row) throw new Error(`seed-dev-data: missing item type "${name}".`)
		return row.id
	}

	const book = getItemType(db, ctx, typeId('Buch'))
	if (!book.effectiveFields.some((field) => field.key === 'illustrator')) {
		await updateItemType(db, ctx, {
			id: book.id,
			name: book.name,
			icon: book.icon,
			tracking: book.tracking,
			parentId: book.parentId,
			fields: [
				...book.fields,
				{ key: 'illustrator', label: 'Illustration von', kind: 'text' },
			],
		})
	}

	// --- Items ----------------------------------------------------------------
	const byKey = new Map<string, string>()
	const add = ({ key, type, input }: SeedItem) => {
		const { id } = createItem(db, ctx, {
			owner: { ownerKind: 'household' },
			...input,
			typeId: typeId(type),
		})
		byKey.set(key, id)
		return id
	}

	const sampleItems: SeedItem[] = [
		{
			key: 'kleiner-prinz',
			type: 'Buch',
			input: {
				name: 'Der kleine Prinz',
				description: 'Gebundenes Exemplar mit Lesenzeichen, ein Geschenk von Oma Hilde.',
				locationId: maxRoom,
				quantity: 1,
				condition: 'Gut',
				status: 'available',
				acquiredOn: isoInDays(-720),
				priceCents: 1299,
				tags: ['Bücher', 'wichtig'],
				attributes: {
					authors: ['Antoine de Saint-Exupéry'],
					illustrator: 'Antoine de Saint-Exupéry',
					isbn: '9783161484100',
					publisher: 'Karl Rauch Verlag',
					year: 1948,
					language: 'Deutsch',
				},
			},
		},
		{
			key: 'narnia',
			type: 'Buch',
			input: {
				name: 'Der Löwe, die Hexe und der Kleiderschrank',
				description: 'Erster Band von Die Chroniken von Narnia.',
				locationId: annaRoom,
				condition: 'Gelesen',
				tags: ['Bücher', 'Kinder'],
				attributes: {
					authors: ['C. S. Lewis'],
					publisher: 'Schneider Verlag',
					year: 1956,
					language: 'Deutsch',
				},
			},
		},
		{
			key: 'maerchen',
			type: 'Buch',
			input: {
				name: "Grimm's Hausmärchen",
				locationId: annaRoom,
				status: 'available',
				tags: ['Bücher', 'Kinder'],
				attributes: {
					authors: ['Jacob Grimm', 'Wilhelm Grimm'],
					publisher: 'Reclam',
					year: 2015,
					language: 'Deutsch',
				},
			},
		},
		{
			key: 'kochbuch',
			type: 'Buch',
			input: {
				name: 'Familienkochbuch',
				description: 'Die meistgekochten Rezepte der letzten Jahre, mit Eselsohr.',
				locationId: kitchen,
				condition: 'Gut',
				tags: ['Bücher', 'Küche'],
				attributes: {
					authors: ['Familie Mustermann'],
					publisher: 'Self publishing',
					year: 2021,
					language: 'Deutsch',
				},
			},
		},
		{
			key: 'ortschronik',
			type: 'Buch',
			input: {
				name: 'Ortschronik Wiesental',
				description: 'Vom Flohmarkt, mit Kapitel über Ziegelei und Nebenbahn.',
				locationId: maxRoom,
				condition: 'Gut',
				tags: ['Bücher'],
				attributes: {
					authors: ['Heimatverein Wiesental'],
					publisher: 'Selbstverlag',
					year: 1987,
					language: 'Deutsch',
				},
			},
		},
		{
			key: 'hammer',
			type: 'Werkzeug',
			input: {
				name: 'Hammer 500 g',
				locationId: workbench,
				priceCents: 1899,
				acquiredOn: isoInDays(-900),
				condition: 'Gut',
				tags: ['Handwerk'],
				attributes: { brand: 'Wera', model: 'Schlagfest 500 g' },
			},
		},
		{
			key: 'schraubendreher',
			type: 'Werkzeug',
			input: {
				name: 'Schraubendreher-Set (12-teilig)',
				locationId: workbench,
				condition: 'Gut',
				tags: ['Handwerk'],
				attributes: { brand: 'Wera', model: 'Kraftform 12' },
			},
		},
		{
			key: 'wasserwaage',
			type: 'Werkzeug',
			input: {
				name: 'Wasserwaage 80 cm',
				description: 'Eine Libelle ist gerissen, noch bedingt nutzbar.',
				locationId: workbench,
				status: 'needs_repair',
				condition: 'Riss im Glas',
				tags: ['Handwerk', 'Reparatur'],
				attributes: { brand: 'Bosch', model: '80 cm' },
			},
		},
		{
			key: 'massband',
			type: 'Werkzeug',
			input: {
				name: 'Maßband 5 m',
				locationId: workbench,
				tags: ['Handwerk'],
				attributes: { brand: 'Stanley', model: 'Tape 5 m' },
			},
		},
		{
			key: 'akkuschrauber',
			type: 'Elektrowerkzeug',
			input: {
				name: 'Akkuschrauber Bosch GSR 18V-55',
				description: 'Mit zwei Akkus und Koffer, Hauptgerät für Holzarbeiten.',
				locationId: garage,
				priceCents: 18900,
				acquiredOn: isoInDays(-630),
				condition: 'Sehr gut',
				tags: ['Handwerk', 'wichtig'],
				attributes: {
					brand: 'Bosch',
					model: 'GSR 18V-55',
					serial: 'BOSCH-2024-0042',
					power_source: 'Akku',
					battery_system: 'Bosch 18V',
					voltage: { value: 18, unit: 'V' },
				},
			},
		},
		{
			key: 'stichsaege',
			type: 'Elektrowerkzeug',
			input: {
				name: 'Stichsäge Bosch PST 900',
				locationId: garage,
				priceCents: 9900,
				condition: 'Gut',
				tags: ['Handwerk'],
				attributes: {
					brand: 'Bosch',
					model: 'PST 900 PEL',
					power_source: 'Netzstrom',
					voltage: { value: 230, unit: 'V' },
				},
			},
		},
		{
			key: 'bohrmaschine',
			type: 'Elektrowerkzeug',
			input: {
				name: 'Bohrmaschine Makita HP0800',
				description: 'Aktuell an Jonas Freund verliehen.',
				locationId: garage,
				status: 'on_loan',
				priceCents: 12900,
				tags: ['Handwerk'],
				attributes: {
					brand: 'Makita',
					model: 'HP0800',
					power_source: 'Netzstrom',
					voltage: { value: 230, unit: 'V' },
				},
			},
		},
		{
			key: 'bitsatz',
			type: 'Ersatzteil',
			input: {
				name: 'Bitsatz 25-teilig',
				locationId: garage,
				quantity: 1,
				unit: 'Satz',
				tags: ['Handwerk'],
				attributes: { manufacturer: 'Wera', part_number: '051356', dimensions: '25 Teile' },
			},
		},
		{
			key: 'schrauben',
			type: 'Ersatzteil',
			input: {
				name: 'Schrauben 4 × 40 mm',
				locationId: workbench,
				quantity: 250,
				unit: 'Stück',
				minQuantity: 50,
				tags: ['Handwerk', 'Vorrat'],
				attributes: {
					manufacturer: 'Spax',
					part_number: 'SPA-4X40',
					dimensions: '4 × 40 mm',
				},
			},
		},
		{
			key: 'staubsaugerbeutel',
			type: 'Ersatzteil',
			input: {
				name: 'Staubsaugerbeutel Miele FJM',
				locationId: pantry,
				quantity: 1,
				unit: 'Stück',
				minQuantity: 2,
				tags: ['Vorrat', 'selten genutzt'],
				attributes: { manufacturer: 'Miele', part_number: 'FJM', dimensions: '3 Dübel' },
			},
		},
		{
			key: 'gluehbirnen',
			type: 'Ersatzteil',
			input: {
				name: 'Glühbirnen E27 warmweiß',
				locationId: pantry,
				quantity: 6,
				unit: 'Stück',
				minQuantity: 3,
				tags: ['Vorrat'],
				attributes: { manufacturer: 'Philips', part_number: 'E27-8W', dimensions: 'E27' },
			},
		},
		{
			key: 'kaffeefilter',
			type: 'Ersatzteil',
			input: {
				name: 'Filter für Kaffeemaschine',
				locationId: kitchen,
				quantity: 3,
				unit: 'Stück',
				minQuantity: 5,
				tags: ['Küche', 'Vorrat'],
				attributes: {
					manufacturer: 'Melitta',
					part_number: 'Filter 1×4',
					dimensions: '1×4',
				},
			},
		},
		{
			key: 'pils',
			type: 'Bier',
			input: {
				name: 'Kellerwald Pils',
				locationId: basement,
				quantity: 12,
				unit: 'Flasche',
				minQuantity: 4,
				tags: ['Vorrat'],
			},
		},
		{
			key: 'toilettenpapier',
			type: 'Verbrauchsmaterial',
			input: {
				name: 'Toilettenpapier',
				locationId: pantry,
				quantity: 12,
				unit: 'Rolle',
				minQuantity: 4,
				tags: ['Vorrat'],
				attributes: {
					brand: 'Charmin',
					preferred_shop: 'dm',
					shop_url: 'https://www.dm.de/',
				},
			},
		},
		{
			key: 'spuelmittel',
			type: 'Verbrauchsmaterial',
			input: {
				name: 'Spülmittel Zitrone',
				locationId: kitchen,
				quantity: 2,
				unit: 'Flasche',
				minQuantity: 2,
				tags: ['Küche', 'Vorrat'],
				attributes: { brand: 'Fairy', preferred_shop: 'Rewe' },
			},
		},
		{
			key: 'kuechenrolle',
			type: 'Verbrauchsmaterial',
			input: {
				name: 'Küchenrolle',
				locationId: pantry,
				quantity: 6,
				unit: 'Rolle',
				minQuantity: 2,
				tags: ['Küche', 'Vorrat'],
				attributes: { brand: 'Zewa', preferred_shop: 'Edeka' },
			},
		},
		{
			key: 'winterjacke',
			type: 'Kleidung',
			input: {
				name: 'Winterjacke navy',
				description: 'Gefütterte Parkajacke, gehört Max.',
				owner: { ownerKind: 'user', ownerId: max.id },
				visibility: 'private',
				locationId: wardrobe,
				priceCents: 8999,
				acquiredOn: isoInDays(-430),
				condition: 'Gut',
				tags: ['Kleidung', 'Winter', 'wichtig'],
				attributes: {
					category: 'Jacke',
					season: ['Herbst', 'Winter'],
					fits: [max.id],
				},
			},
		},
		{
			key: 'kinderschuh',
			type: 'Kleidung',
			input: {
				name: 'Kinderschuh Gr. 28',
				description: 'Zu klein geworden, zum Verschenken gedacht.',
				locationId: wardrobe,
				status: 'outgrown',
				condition: 'Gut',
				tags: ['Kleidung', 'Kinder'],
				attributes: {
					category: 'Schuhe',
					season: ['Frühling', 'Herbst'],
				},
			},
		},
		{
			key: 'wollpullover',
			type: 'Kleidung',
			input: {
				name: 'Wollpullover burgunder',
				locationId: wardrobe,
				condition: 'Gut',
				tags: ['Kleidung', 'Winter'],
				attributes: {
					category: 'Oberteil',
					season: ['Herbst', 'Winter'],
					fits: [anna.id],
				},
			},
		},
		{
			key: 'laptop',
			type: 'Elektronik',
			input: {
				name: 'Laptop Lenovo ThinkPad X270',
				description: 'Arbeitslaptop von Max, mit Ladecase.',
				owner: { ownerKind: 'user', ownerId: max.id },
				visibility: 'private',
				locationId: maxRoom,
				status: 'in_use',
				priceCents: 65000,
				acquiredOn: isoInDays(-800),
				condition: 'Gut',
				tags: ['Elektronik', 'wichtig'],
				attributes: {
					brand: 'Lenovo',
					model: 'ThinkPad X270',
					serial: 'PF-3X7C21',
					warranty_until: isoInDays(180),
				},
			},
		},
		{
			key: 'ipad',
			type: 'Elektronik',
			input: {
				name: 'Tablet iPad (9. Generation)',
				owner: { ownerKind: 'user', ownerId: max.id },
				visibility: 'private',
				locationId: annaRoom,
				priceCents: 34900,
				acquiredOn: isoInDays(-500),
				condition: 'Sehr gut',
				tags: ['Elektronik', 'Kinder'],
				attributes: {
					brand: 'Apple',
					model: 'iPad 9',
					serial: 'IPAD-9-00417',
					warranty_until: isoInDays(120),
				},
			},
		},
		{
			key: 'kaffeevollautomat',
			type: 'Elektronik',
			input: {
				name: 'Kaffeevollautomat Jura E8',
				locationId: kitchen,
				priceCents: 89900,
				acquiredOn: isoInDays(-1100),
				condition: 'Gut',
				tags: ['Elektronik', 'Küche', 'wichtig'],
				attributes: {
					brand: 'Jura',
					model: 'E8',
					serial: 'JURA-E8-0021',
					warranty_until: isoInDays(240),
				},
			},
		},
		{
			key: 'kaffeemaschine-alt',
			type: 'Elektronik',
			input: {
				name: 'Filterkaffeemaschine (alt)',
				description: 'Ersetzt durch den Kaffeevollautomat, noch im Schrank.',
				locationId: pantry,
				status: 'archived',
				tags: ['Küche', 'selten genutzt'],
				attributes: { brand: 'Bosch', model: 'TKA 3' },
			},
		},
		{
			key: 'kamera',
			type: 'Elektronik',
			input: {
				name: 'Kamera Canon EOS 200D',
				description: 'Soll an Anna übergehen, die Übergabe steht noch aus.',
				locationId: maxRoom,
				priceCents: 42900,
				acquiredOn: isoInDays(-950),
				condition: 'Gut',
				tags: ['Elektronik', 'wichtig'],
				attributes: {
					brand: 'Canon',
					model: 'EOS 200D',
					serial: 'CAN-200D-7781',
					warranty_until: isoInDays(90),
				},
			},
		},
		{
			key: 'projektor',
			type: 'Elektronik',
			input: {
				name: 'Beamer BenQ GV11',
				description: 'Für den Filmabend, Max hat ihn angefragt.',
				locationId: attic,
				priceCents: 47900,
				tags: ['Elektronik', 'selten genutzt'],
				attributes: { brand: 'BenQ', model: 'GV11', serial: 'BENQ-GV11-018' },
			},
		},
		{
			key: 'zelt',
			type: 'Elektronik',
			input: {
				name: 'Zelt für drei Personen',
				description: 'An Lisa Nachbarin verliehen.',
				locationId: attic,
				status: 'on_loan',
				priceCents: 15900,
				tags: ['Sommer', 'selten genutzt'],
				attributes: { brand: 'Decathlon', model: 'Quechua 3' },
			},
		},
		{
			key: 'staubsauger',
			type: 'Elektronik',
			input: {
				name: 'Staubsauger Miele Compact C1',
				locationId: pantry,
				priceCents: 25900,
				acquiredOn: isoInDays(-1500),
				condition: 'Gut',
				tags: ['Elektronik', 'wichtig'],
				attributes: { brand: 'Miele', model: 'Compact C1', serial: 'MIELE-C1-0099' },
			},
		},
		{
			key: 'ziegel',
			type: 'Ersatzteil',
			input: {
				name: 'Ziegelstein mit Stempel',
				description: 'Fundstück von der alten Ziegelei, gestempelt „ZW 1908“.',
				locationId: attic,
				tags: ['selten genutzt'],
			},
		},
		{
			key: 'powerbank',
			type: 'Elektronik',
			input: { name: 'Powerbank', tags: ['Elektronik'] },
		},
		{
			key: 'ladekabel',
			type: 'Elektronik',
			input: { name: 'USB-C-Ladekabel', tags: ['Elektronik'] },
		},
		{
			key: 'kopfhoerer',
			type: 'Elektronik',
			input: { name: 'Bluetooth-Kopfhörer', tags: ['Elektronik'] },
		},
	]

	for (const item of sampleItems) add(item)

	// Each tasting is saved by its author, just like in the item form.
	const pils = byKey.get('pils')!
	for (const rating of [
		{
			userId: anna.id,
			score: 5,
			date: isoInDays(-3),
			comment: 'Schön herb mit einer feinen Zitrusnote.',
		},
		{ userId: max.id, score: 3 },
	]) {
		const author = loadAuthCtx(db, rating.userId)
		if (!author) continue
		const { item, permissions } = getItem(db, author, pils)
		if (!permissions.canEdit) continue
		updateItem(db, author, { id: pils, version: item.version, attributes: { taste: [rating] } })
	}

	// --- Photos -----------------------------------------------------------------
	// Generated placeholder pictures go through the real upload path (re-encode,
	// blob store, event); the dev server's job worker renders the thumbnails.
	const samplePhotos: [key: string, label: string, from: string, to: string][] = [
		['akkuschrauber', 'Akkuschrauber', '#1c7ed6', '#0b3d6e'],
		['akkuschrauber', 'Akkus und Koffer', '#2f9e44', '#14532d'],
		['kaffeevollautomat', 'Kaffeevollautomat', '#f08c00', '#7c2d12'],
		['kleiner-prinz', 'Der kleine Prinz', '#7048e8', '#2e1065'],
		['winterjacke', 'Winterjacke', '#495057', '#111827'],
	]
	const store = getBlobStore()
	for (const [key, label, from, to] of samplePhotos) {
		await uploadAttachment(db, ctx, store, {
			itemId: byKey.get(key)!,
			kind: 'photo',
			fileName: `${key}.jpg`,
			bytes: await placeholderPhoto(label, from, to),
		})
	}

	// Personal items: Anna may view Max's laptop, Gast sees nothing private.
	db.insert(itemRelations)
		.values([
			{
				fromItemId: byKey.get('bitsatz')!,
				toItemId: byKey.get('akkuschrauber')!,
				kind: 'accessory_of',
				createdBy: adminUser.id,
			},
			{
				fromItemId: byKey.get('staubsaugerbeutel')!,
				toItemId: byKey.get('staubsauger')!,
				kind: 'fits',
				createdBy: adminUser.id,
			},
			{
				fromItemId: byKey.get('kaffeevollautomat')!,
				toItemId: byKey.get('kaffeemaschine-alt')!,
				kind: 'replaces',
				createdBy: adminUser.id,
			},
		])
		.onConflictDoNothing()
		.run()
	for (const [key, otherKey] of [
		['bitsatz', 'akkuschrauber'],
		['staubsaugerbeutel', 'staubsauger'],
		['kaffeevollautomat', 'kaffeemaschine-alt'],
	]) {
		recordEvent(db, {
			actorId: adminUser.id,
			action: 'item.relation_added',
			itemId: byKey.get(key)!,
			diff: { related: { from: null, to: byKey.get(otherKey)! } },
		})
	}

	// --- External borrowers and loans ----------------------------------------
	const contact = (name: string, email: string | null, phone: string | null) => {
		const existing = db
			.select({ id: contacts.id })
			.from(contacts)
			.where(eq(contacts.name, name))
			.get()
		if (existing) return existing.id
		const id = uuid()
		db.insert(contacts)
			.values({ id, name, email, phone, notes: null, createdBy: adminUser.id })
			.run()
		return id
	}
	const lisa = contact('Lisa Nachbarin', 'lisa.nachbarin@example.de', '+49 170 1234567')
	const jonas = contact('Jonas Freund', 'jonas.freund@example.de', null)

	const loanRows = [
		{
			id: uuid(),
			itemId: byKey.get('zelt')!,
			borrowerContactId: lisa,
			borrowerUserId: null,
			status: 'out' as const,
			requestedBy: adminUser.id,
			decidedBy: adminUser.id,
			decidedAt: inDays(-3),
			lentBy: adminUser.id,
			outAt: inDays(-3),
			dueOn: isoInDays(14),
			note: 'Für das Wochenende am See.',
		},
		{
			id: uuid(),
			itemId: byKey.get('bohrmaschine')!,
			borrowerContactId: jonas,
			borrowerUserId: null,
			status: 'out' as const,
			requestedBy: anna.id,
			decidedBy: adminUser.id,
			decidedAt: inDays(-1),
			lentBy: adminUser.id,
			outAt: inDays(-1),
			dueOn: isoInDays(7),
			note: 'Regal aufbauen.',
		},
		{
			id: uuid(),
			itemId: byKey.get('wasserwaage')!,
			borrowerContactId: null,
			borrowerUserId: anna.id,
			status: 'returned' as const,
			requestedBy: anna.id,
			decidedBy: adminUser.id,
			decidedAt: inDays(-30),
			lentBy: adminUser.id,
			outAt: inDays(-28),
			dueOn: isoInDays(-21),
			returnedAt: inDays(-22),
			returnedBy: anna.id,
			note: 'Zurückgegeben, Glas war schon gerissen.',
		},
		{
			id: uuid(),
			itemId: byKey.get('projektor')!,
			borrowerContactId: null,
			borrowerUserId: max.id,
			status: 'requested' as const,
			requestedBy: max.id,
			dueOn: isoInDays(20),
			note: 'Für den Filmabend mit den Nachbarn.',
		},
	]
	db.insert(loans).values(loanRows).run()

	// --- Ownership transfers --------------------------------------------------
	db.insert(transfers)
		.values([
			{
				id: uuid(),
				itemId: byKey.get('kamera')!,
				fromOwnerKind: 'household',
				fromOwnerId: null,
				toOwnerId: anna.id,
				status: 'pending',
				note: 'Anna übernimmt die Kamera und kümmert sich um die Fotos.',
				createdBy: adminUser.id,
			},
			{
				id: uuid(),
				itemId: byKey.get('maerchen')!,
				fromOwnerKind: 'household',
				fromOwnerId: null,
				toOwnerId: gast.id,
				status: 'declined',
				note: 'Gast möchte die Märchen nicht besitzen.',
				createdBy: adminUser.id,
				resolvedBy: gast.id,
				resolvedAt: inDays(-5),
			},
		])
		.run()

	// --- Stock ledger and history --------------------------------------------
	const stock = [
		['schrauben', 250, 250, 'restocked', 'Großpackung gekauft'],
		['toilettenpapier', 12, 12, 'restocked', 'Vorrat aufgefüllt'],
		['gluehbirnen', -2, 6, 'used', 'Zwei Birnen getauscht'],
		['kaffeefilter', -2, 3, 'used', 'Filter aufgebraucht'],
		['staubsaugerbeutel', -3, 1, 'used', 'Beutel gewechselt'],
	] as const
	db.insert(stockMoves)
		.values(
			stock.map(([key, delta, quantityAfter, reason, note]) => ({
				id: uuid(),
				itemId: byKey.get(key)!,
				delta,
				quantityAfter,
				reason,
				note,
				userId: adminUser.id,
				at: inDays(-2),
			})),
		)
		.run()
	for (const [key, delta, quantityAfter, , note] of stock) {
		recordEvent(db, {
			actorId: adminUser.id,
			action: 'item.stock_adjusted',
			itemId: byKey.get(key)!,
			diff: { quantity: { from: quantityAfter - delta, to: quantityAfter }, note },
			at: inDays(-2),
		})
	}
	recordEvent(db, {
		actorId: anna.id,
		action: 'item.lent',
		itemId: byKey.get('wasserwaage')!,
		diff: { status: { from: 'available', to: 'on_loan' } },
		at: inDays(-28),
	})
	recordEvent(db, {
		actorId: adminUser.id,
		action: 'item.returned',
		itemId: byKey.get('wasserwaage')!,
		diff: { status: { from: 'on_loan', to: 'needs_repair' } },
		at: inDays(-22),
	})
	recordEvent(db, {
		actorId: adminUser.id,
		action: 'item.status_changed',
		itemId: byKey.get('kinderschuh')!,
		diff: { status: { from: 'available', to: 'outgrown' } },
		at: inDays(-60),
	})

	// --- Inbox -----------------------------------------------------------------
	const notice = (
		userId: string,
		kind: string,
		key: string,
		payload: Record<string, unknown>,
		daysAgo: number,
		read = false,
	) =>
		db
			.insert(notifications)
			.values({
				id: uuid(),
				userId,
				kind,
				itemId: byKey.get(key)!,
				payload,
				readAt: read ? inDays(daysAgo) : null,
				createdAt: inDays(-daysAgo),
			})
			.run()
	notice(
		adminUser.id,
		'stock.low',
		'kaffeefilter',
		{ quantity: 3, minQuantity: 5, unit: 'Stück' },
		0,
	)
	notice(
		adminUser.id,
		'loan.requested',
		'projektor',
		{ actorName: 'Max Mustermann', quantity: 1, dueOn: isoInDays(20) },
		1,
	)
	notice(
		adminUser.id,
		'transfer.requested',
		'kamera',
		{ actorName: 'Administrator', itemName: 'Kamera Canon EOS 200D' },
		2,
	)
	notice(
		anna.id,
		'transfer.requested',
		'kamera',
		{ actorName: 'Administrator', itemName: 'Kamera Canon EOS 200D' },
		2,
	)
	notice(
		anna.id,
		'stock.low',
		'staubsaugerbeutel',
		{ quantity: 1, minQuantity: 2, unit: 'Stück' },
		3,
		true,
	)

	await seedSites(db, {
		admin: ctx,
		member: {
			userId: max.id,
			admin: false,
			rights: { ...ADMIN_RIGHTS, types: 'own', tags: false },
		},
		brickId: byKey.get('ziegel')!,
		chronicleId: byKey.get('ortschronik')!,
	})

	db.insert(events)
		.values({
			id: uuid(),
			itemId: null,
			actorId: adminUser.id,
			action: SEEDED_ACTION,
			diff: { items: sampleItems.length, users: people.length, tags: tagNames.length },
		})
		.run()

	console.log(
		`seed-dev-data: ${sampleItems.length} Gegenstände, ${people.length} Konten, ${tagNames.length} Schlagwörter angelegt.`,
	)
	console.log(`seed-dev-data: admin-Passwort: ${DEV_ADMIN_PASSWORD}`)
	console.log(`seed-dev-data: Passwort neu angelegter Beispielkonten: ${DEV_PASSWORD}`)
}

/** Invented places around the Schwäbische Alb. */
async function seedSites(
	db: AppDb,
	who: {
		admin: AuthCtx
		member: AuthCtx
		brickId: string
		chronicleId: string
	},
) {
	const { admin, member } = who
	const photo = async (siteId: string, label: string) =>
		uploadSitePhoto(db, member, getBlobStore(), {
			siteId,
			fileName: `${label}.jpg`,
			bytes: await placeholderPhoto(label, '#8d7b68', '#3b2f2f'),
		})

	const brickworks = createSite(db, member, {
		name: 'Ziegelei Wiesental',
		aliases: 'Ziegelhütte Roth, Werk Amsel',
		category: 'industry',
		lat: 48.4112,
		lng: 9.4968,
		condition: 'ruin',
		access: 'permission',
		accessNote: 'Privatgrund, vorher beim Hof nebenan fragen.',
		usage: 'vacant',
		hazards: ['collapse', 'fall'],
		hazardNote: 'Gewölbe des Ringofens an der Südseite eingestürzt.',
		security: ['none'],
		checkedOn: '2026-10-12',
		built: '1897',
		usedUntil: '1968',
		summary: 'Ringofen mit Schornsteinstumpf am Waldrand.',
		facts: [
			{ label: 'Bauart', value: 'Ringofen mit 14 Kammern' },
			{ label: 'Nutzfläche', value: '750 m²' },
			{ label: 'Wandstärke', value: '1,6–3,2 m' },
			{ label: 'Bauherr', value: 'Gebrüder Roth (erfunden)' },
		],
	}).id
	// Cited by two sites, and the book is in the inventory.
	const chronicle = createEntry(db, member, {
		title: 'Ortschronik Wiesental',
		author: 'Heimatverein Wiesental',
		publisher: 'Selbstverlag',
		year: '1987',
		itemId: who.chronicleId,
	}).id
	await seedScan(db, member.userId, chronicle, {
		scan: 'chronicle',
		originalName: 'ortschronik-wiesental.pdf',
	})
	// Not cited anywhere, so it can be deleted.
	const mills = createEntry(db, member, {
		title: 'Mühlen der Alb (erfunden)',
		author: 'Lindner, Eva',
		publisher: 'Albverlag',
		year: '2003, 2. Aufl.',
	}).id
	await seedScan(db, member.userId, mills, {
		scan: 'mills',
		originalName: 'muehlen-der-alb.pdf',
	})
	// Add a source before citing it: a number the article already cites counts as taken.
	addSource(db, member, {
		siteId: brickworks,
		entryId: chronicle,
		pages: 'S. 112',
	})
	addSource(db, member, {
		siteId: brickworks,
		entry: { title: 'Erzählung einer Anwohnerin', year: 'Oktober 2025' },
	})
	updateSite(db, member, {
		id: brickworks,
		version: 1,
		article: '## Bauwerk\n\nDie Ziegelei brannte Dachziegel für die Dörfer der Umgebung.[^1]',
	})
	updateSite(db, member, {
		id: brickworks,
		version: 2,
		article:
			'## Bauwerk\n\nDie Ziegelei brannte Dachziegel für die Dörfer der Umgebung.[^1]\n\n## Heute\n\n- Ringofen halb eingestürzt\n- Schornstein auf etwa 8 m gekappt',
		timeline: [
			{ date: '1897', text: 'Bau durch die Gebrüder Roth[^1]' },
			{ date: 'um 1930', text: 'Höchststand mit etwa 40 Beschäftigten[^1]' },
			{ date: '1968', text: 'Ende des Betriebs, danach steht der Ofen leer[^2]' },
		],
	})

	for (const part of [
		{
			name: 'Ringofen',
			note: 'Einstieg an der Nordseite',
			lat: 48.4116,
			lng: 9.4963,
			access: 'closed' as const,
			hazards: ['collapse' as const],
		},
		{ name: 'Schornsteinstumpf', lat: 48.41085, lng: 9.4974 },
		{
			name: 'Lehmgrube',
			note: 'Heute ein Tümpel',
			...drawn('area', [
				[48.4127, 9.4951],
				[48.4128, 9.4959],
				[48.4124, 9.4963],
				[48.4121, 9.4957],
				[48.4122, 9.495],
			]),
		},
		{
			name: 'Werksgelände',
			note: 'Umriss nach dem Lageplan',
			...drawn('area', [
				[48.412, 9.4954],
				[48.4119, 9.4979],
				[48.4105, 9.4983],
				[48.4103, 9.496],
				[48.411, 9.4952],
			]),
		},
	]) {
		addPart(db, member, { siteId: brickworks, ...part })
	}

	const viaduct = createSite(db, member, {
		name: 'Viadukt im Seltbachtal',
		category: 'railway',
		lat: 48.4641,
		lng: 9.4235,
		condition: 'intact',
		access: 'free',
		heritage: 'building',
		built: '1912',
		usedUntil: '1976',
		summary: 'Sieben Steinbögen der stillgelegten Nebenbahn.',
		facts: [
			{ label: 'Maße', value: '142 m lang, 23 m hoch' },
			{ label: 'Bauart', value: 'Bogenbrücke aus Kalkstein' },
		],
	}).id
	addSource(db, member, {
		siteId: viaduct,
		entry: {
			title: 'Denkmalliste des Landkreises (erfunden)',
			url: 'https://example.org/denkmal/viadukt',
		},
	})
	addSource(db, member, { siteId: viaduct, entryId: chronicle, pages: 'S. 140–143' })
	// As written before the bibliography existed: own text, no entry.
	db.insert(siteSources)
		.values({ siteId: viaduct, number: 3, text: 'Infotafel am Radweg, gelesen im Mai 2025' })
		.run()
	addPart(db, member, { siteId: viaduct, name: 'Aufgang Ost', lat: 48.46452, lng: 9.42447 })
	addPart(db, member, {
		siteId: viaduct,
		name: 'Trasse der Nebenbahn',
		note: 'Vom Bahnhof Hinterwald über den Viadukt',
		...drawn('line', [
			[48.4389, 9.4622],
			[48.4418, 9.4571],
			[48.4452, 9.4539],
			[48.4489, 9.4498],
			[48.4521, 9.4441],
			[48.4556, 9.4402],
			[48.459, 9.4352],
			[48.4628, 9.4297],
			[48.4643, 9.4268],
			[48.46452, 9.42447],
			[48.4641, 9.4235],
			[48.4633, 9.4212],
			[48.4629, 9.4176],
		]),
	})
	updateSite(db, member, {
		id: viaduct,
		version: 1,
		article:
			'Der Viadukt steht unter Denkmalschutz.[^1] Er gehörte zur Nebenbahn, die 1976 stillgelegt wurde.[^2] Heute führt ein Radweg darüber.[^3]',
	})

	createSite(db, admin, {
		name: 'Burgruine Falkenhalde',
		category: 'castle',
		lat: 48.4937,
		lng: 9.3871,
		condition: 'remains',
		access: 'free',
		heritage: 'ground',
		built: 'um 1250',
		summary: 'Mauerreste und Halsgraben über dem Tal.',
	})

	createSite(db, admin, {
		name: 'Untere Sägmühle',
		category: 'mill',
		lat: 48.3724,
		lng: 9.5513,
		condition: 'altered',
		access: 'guided',
		accessNote: 'Führung am Mühlentag.',
		usage: 'partly_used',
		security: ['cameras', 'alarm'],
		summary: 'Wasserrad soll erhalten sein.',
	})

	createSite(db, member, {
		name: 'Alter Bahnhof Hinterwald',
		category: 'railway',
		lat: 48.4389,
		lng: 9.4622,
		condition: 'gone',
		usedUntil: '1976',
		summary: '1990 abgerissen, nur der Bahnsteig ist zu erahnen.',
	})

	// Three neighbours within walking distance of each other, close to the viaduct.
	createSite(db, member, {
		name: 'Erzstollen Seltbach',
		aliases: 'Deckname „Dachs“',
		category: 'mining',
		lat: 48.4582,
		lng: 9.4371,
		condition: 'decayed',
		access: 'closed',
		hazards: ['collapse', 'pollutants'],
		accessNote: 'Mundloch vergittert, Fledermausquartier.',
		built: 'um 1780',
		usedUntil: '1923',
		summary: 'Kurzer Stollen auf Bohnerz mit gemauertem Mundloch.',
	})
	createSite(db, member, {
		name: 'Kapelle St. Wendelin',
		category: 'religious',
		lat: 48.4547,
		lng: 9.4316,
		condition: 'intact',
		access: 'free',
		heritage: 'building',
		built: '1734',
		summary: 'Feldkapelle unter zwei Linden, tagsüber geöffnet.',
	})
	createSite(db, admin, {
		name: 'Grenzstein am Dreiländereck',
		category: 'monument',
		lat: 48.4613,
		lng: 9.4298,
		condition: 'altered',
		access: 'free',
		built: '1558',
		summary: 'Wappenstein dreier Herrschaften, 1985 neu aufgestellt.',
	})

	await photo(viaduct, 'Viadukt')
	const now = await photo(brickworks, 'Ringofen heute')
	const then = await photo(brickworks, 'Ringofen früher')
	updatePhoto(db, member, { id: now.id, compare: 'now', dated: 'Oktober 2026' })
	updatePhoto(db, member, {
		id: then.id,
		compare: 'then',
		dated: 'um 1930',
		credit: 'Gemeindearchiv (erfunden)',
	})
	for (const [label, group] of [
		['Brennkammer', 'Ringofen'],
		['Trockenschuppen', 'Nebengebäude'],
		['Schürlöcher', 'Ringofen'],
	] as const) {
		const { id } = await photo(brickworks, label)
		updatePhoto(db, member, { id, group, caption: label })
	}
	linkItem(db, member, { siteId: brickworks, itemId: who.brickId })
}

/** A scan that has been read, written without the OCR worker. */
async function seedScan(
	db: AppDb,
	userId: string,
	entryId: string,
	sample: { scan: SampleScan; originalName: string },
) {
	const store = getBlobStore()
	const { pdf, pages } = await sampleScan(sample.scan)
	const sha256 = await store.put(pdf)
	const stored = await Promise.all(
		pages.map(async (page) => ({
			...page,
			sha256: await store.put(page.scan),
			figure: page.figure && { ...page.figure, sha256: await store.put(page.figure.data) },
		})),
	)
	db.transaction((tx) => {
		const { id: documentId } = tx
			.insert(bibliographyDocuments)
			.values({
				entryId,
				sha256,
				pdfSha256: sha256,
				originalName: sample.originalName,
				script: 'roman',
				pageCount: stored.length,
				createdBy: userId,
			})
			.returning({ id: bibliographyDocuments.id })
			.get()
		for (const { number, width, height, markdown, sha256, figure } of stored) {
			const { id: pageId } = tx
				.insert(bibliographyPages)
				.values({
					documentId,
					number,
					width,
					height,
					markdown,
					sha256,
				})
				.returning({ id: bibliographyPages.id })
				.get()
			if (figure)
				tx.insert(bibliographyFigures)
					.values({ pageId, name: figure.name, sha256: figure.sha256 })
					.run()
		}
		ensurePageIndex(tx)
		enqueueFolder(tx, documentId)
	})
}

/** A 1200 × 900 JPEG with a diagonal gradient, a few soft circles and a caption. */
async function placeholderPhoto(label: string, from: string, to: string): Promise<Uint8Array> {
	const escaped = label.replace(/&/g, '&amp;').replace(/</g, '&lt;')
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
	<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
		<stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>
	</linearGradient></defs>
	<rect width="1200" height="900" fill="url(#g)"/>
	<circle cx="920" cy="220" r="260" fill="#fff" fill-opacity="0.08"/>
	<circle cx="260" cy="700" r="320" fill="#fff" fill-opacity="0.06"/>
	<text x="600" y="470" text-anchor="middle" font-family="sans-serif" font-size="84" font-weight="700" fill="#fff">${escaped}</text>
</svg>`
	return new Uint8Array(await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer())
}

const force = process.argv.includes('--force')
const db = openDatabase(getEnv().DATABASE_PATH)
try {
	await seed(db, force)
} finally {
	closeDatabase(db)
}
