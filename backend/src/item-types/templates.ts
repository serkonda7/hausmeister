// Built-in item types (see builtin.ts): created on a fresh instance, and changes here reach existing instances on their next start.
// Keep each `key` stable, and a field's `key` too: they link a template to the type and fields it became.
// Quantity, unit, min quantity, serial-free receipts etc. are real item columns
// or attachments, so they are not repeated as attributes here.
// What a spare part fits is an item relation, not a field.
import type { FieldDefinition } from 'shared/src/item-types/fields'
import type { TypeIcon } from 'shared/src/item-types/icons'
import type { TrackingMode } from 'shared/src/item-types/type-input'

export type StarterTemplate = {
	key: string
	name: string
	icon: TypeIcon
	tracking: TrackingMode
	parentKey?: string
	fields: FieldDefinition[]
}

const brand: FieldDefinition = { key: 'brand', label: 'Marke', kind: 'text' }
const model: FieldDefinition = { key: 'model', label: 'Modell', kind: 'text' }
const serial: FieldDefinition = { key: 'serial', label: 'Seriennummer', kind: 'text' }

/** Parents come before their children. */
export const STARTER_TEMPLATES: StarterTemplate[] = [
	{
		key: 'book',
		name: 'Buch',
		icon: 'book',
		tracking: 'individual',
		fields: [
			{ key: 'subtitle', label: 'Untertitel', kind: 'text' },
			{
				key: 'authors',
				suggestValues: true,
				label: 'Autor(en)',
				kind: 'text',
				multiple: true,
				required: true,
			},
			{ key: 'isbn', label: 'ISBN', kind: 'isbn', lookup: ['dnb', 'openlibrary'] },
			{ key: 'publisher', suggestValues: true, label: 'Verlag', kind: 'text' },
			{ key: 'year', label: 'Jahr', kind: 'integer', min: 1450, max: 2100 },
			{ key: 'language', suggestValues: true, label: 'Sprache', kind: 'text' },
			{ key: 'dedication', label: 'Widmung', kind: 'longtext' },
		],
	},
	{
		key: 'tool',
		name: 'Werkzeug',
		icon: 'tool',
		tracking: 'individual',
		fields: [brand, model, serial],
	},
	{
		key: 'power_tool',
		name: 'Elektrowerkzeug',
		icon: 'plug',
		tracking: 'individual',
		parentKey: 'tool',
		fields: [
			{
				key: 'power_source',
				label: 'Energiequelle',
				kind: 'select',
				options: ['Akku', 'Netzstrom', 'Benzin', 'Druckluft'],
			},
			{
				key: 'battery_system',
				label: 'Akkusystem',
				kind: 'text',
				help: 'z. B. „Bosch 18V“ oder „Makita 18V LXT“',
			},
			{ key: 'voltage', label: 'Spannung', kind: 'measure', units: ['V'] },
		],
	},
	{
		key: 'spare_part',
		name: 'Ersatzteil',
		icon: 'nut',
		tracking: 'stock',
		fields: [
			{ key: 'manufacturer', label: 'Hersteller', kind: 'text' },
			{ key: 'part_number', label: 'Teilenummer', kind: 'text' },
			{ key: 'dimensions', label: 'Maße', kind: 'text', help: 'z. B. 30 × 12 mm' },
		],
	},
]
