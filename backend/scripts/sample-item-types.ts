import type { FieldDefinition } from 'shared/src/item-types/fields'
import type { StarterTemplate } from '../src/item-types/templates'

// Custom types used only by the example household.
const brand: FieldDefinition = { key: 'brand', label: 'Marke', kind: 'text' }
const model: FieldDefinition = { key: 'model', label: 'Modell', kind: 'text' }
const serial: FieldDefinition = { key: 'serial', label: 'Seriennummer', kind: 'text' }

export const sampleItemTypes: Omit<StarterTemplate, 'key' | 'parentKey'>[] = [
	{
		name: 'Bier',
		icon: 'bottle',
		tracking: 'stock',
		fields: [{ key: 'taste', label: 'Geschmack', kind: 'rating' }],
	},
	{
		name: 'Verbrauchsmaterial',
		icon: 'bottle',
		tracking: 'stock',
		fields: [
			brand,
			{ key: 'preferred_shop', label: 'Bevorzugter Laden', kind: 'text' },
			{ key: 'shop_url', label: 'Link zum Shop', kind: 'url' },
		],
	},
	{
		name: 'Kleidung',
		icon: 'shirt',
		tracking: 'individual',
		fields: [
			{
				key: 'category',
				label: 'Kategorie',
				kind: 'select',
				options: [
					'Oberteil',
					'Hose',
					'Kleid / Rock',
					'Jacke',
					'Schuhe',
					'Unterwäsche',
					'Accessoire',
				],
			},
			{
				key: 'season',
				label: 'Saison',
				kind: 'multiselect',
				options: ['Frühling', 'Sommer', 'Herbst', 'Winter'],
			},
			{ key: 'fits', label: 'Passt', kind: 'user', multiple: true },
		],
	},
	{
		name: 'Elektronik',
		icon: 'device-laptop',
		tracking: 'individual',
		fields: [
			brand,
			model,
			serial,
			{
				key: 'warranty_until',
				label: 'Garantie bis',
				kind: 'date',
				reminder: true,
				help: 'Erinnerung kurz vor Ablauf',
			},
		],
	},
]
