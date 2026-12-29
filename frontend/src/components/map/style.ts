// The dark map style over OpenFreeMap's vector tiles (OpenMapTiles schema): quiet
// land, clear railways, tracks and paths, German names, no icons.
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'
import { MAP_ORIGIN } from 'shared/src/maps'

/** The tile source, by the id used in the layers below. */
export const BASE_SOURCE = 'base'

const LAND = '#212427'
const WOOD = '#24312a'
const GREEN = '#222c27'
const AREA = '#26292d'
/** Lines and areas drawn for parts of a site (engine.tsx fills the source). */
export const SHAPE_SOURCE = 'shapes'
export const SHAPE_FILL = 'shape-fill'
export const SHAPE_LINE = 'shape-line'
const WATER = '#2f5468'
const PLACE = '#c3c7ce'
const QUIET = '#8b909a'

const NAME: ExpressionSpecification = [
	'coalesce',
	['get', 'name:de'],
	['get', 'name:latin'],
	['get', 'name'],
]
const is = (key: string, ...values: string[]): ExpressionSpecification => [
	'match',
	['get', key],
	values,
	true,
	false,
]
const tunnel: ExpressionSpecification = ['==', ['get', 'brunnel'], 'tunnel']
/** Line width or text size growing with the zoom: zoom, value, zoom, value, … */
const byZoom = (...stops: number[]): ExpressionSpecification => [
	'interpolate',
	['exponential', 1.4],
	['zoom'],
	...stops,
]

const fill = (
	id: string,
	layer: string,
	color: string,
	filter?: ExpressionSpecification,
	minzoom = 0,
): LayerSpecification => ({
	id,
	type: 'fill',
	source: BASE_SOURCE,
	'source-layer': layer,
	minzoom,
	...(filter && { filter }),
	paint: { 'fill-color': color },
})

const line = (
	id: string,
	layer: string,
	color: string,
	width: ExpressionSpecification,
	filter: ExpressionSpecification,
	o: { minzoom?: number; dash?: number[] } = {},
): LayerSpecification => ({
	id,
	type: 'line',
	source: BASE_SOURCE,
	'source-layer': layer,
	minzoom: o.minzoom ?? 0,
	filter,
	layout: { 'line-join': 'round', 'line-cap': o.dash ? 'butt' : 'round' },
	paint: {
		'line-color': color,
		'line-width': width,
		...(o.dash && { 'line-dasharray': o.dash }),
		...(layer === 'transportation' && { 'line-opacity': ['case', tunnel, 0.45, 1] }),
	},
})

const label = (
	id: string,
	layer: string,
	color: string,
	size: ExpressionSpecification,
	o: {
		filter?: ExpressionSpecification
		minzoom?: number
		maxzoom?: number
		alongLine?: boolean
	} = {},
): LayerSpecification => ({
	id,
	type: 'symbol',
	source: BASE_SOURCE,
	'source-layer': layer,
	minzoom: o.minzoom ?? 0,
	maxzoom: o.maxzoom ?? 24,
	...(o.filter && { filter: o.filter }),
	layout: {
		'text-field': NAME,
		'text-font': ['Noto Sans Regular'],
		'text-size': size,
		'text-max-width': 8,
		...(layer === 'place' && { 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }),
		...(o.alongLine && { 'symbol-placement': 'line', 'symbol-spacing': 350 }),
	},
	paint: { 'text-color': color, 'text-halo-color': LAND, 'text-halo-width': 1.3 },
})

const ROAD = 'transportation'

const LAYERS: LayerSpecification[] = [
	{ id: 'background', type: 'background', paint: { 'background-color': LAND } },
	fill(
		'built-up',
		'landuse',
		AREA,
		is(
			'class',
			'residential',
			'industrial',
			'commercial',
			'retail',
			'railway',
			'military',
			'quarry',
		),
	),
	fill('green', 'landcover', GREEN, is('class', 'grass', 'wetland', 'farmland')),
	fill('wood', 'landcover', WOOD, is('class', 'wood')),
	fill('sand', 'landcover', '#2b2a27', is('class', 'sand', 'rock')),
	fill('ice', 'landcover', '#3a434a', is('class', 'ice')),
	line('stream', 'waterway', WATER, byZoom(8, 0.6, 14, 1.6, 18, 6), ['!', tunnel]),
	fill('water', 'water', WATER, ['!', tunnel]),
	fill('building', 'building', '#4a4f59', undefined, 13),
	line('path', ROAD, '#a39a86', byZoom(12, 0.6, 14, 1.1, 18, 3.5), is('class', 'path', 'track'), {
		minzoom: 12,
		dash: [3, 2],
	}),
	line(
		'minor',
		ROAD,
		'#50555e',
		byZoom(11, 0.5, 14, 2, 18, 12),
		is('class', 'minor', 'service', 'busway', 'raceway'),
		{ minzoom: 11 },
	),
	line('tertiary', ROAD, '#5c616a', byZoom(8, 0.5, 14, 3, 18, 15), is('class', 'tertiary'), {
		minzoom: 8,
	}),
	line(
		'major',
		ROAD,
		'#626873',
		byZoom(6, 0.5, 14, 4, 18, 18),
		is('class', 'secondary', 'primary', 'trunk'),
		{ minzoom: 6 },
	),
	line('motorway', ROAD, '#777c85', byZoom(4, 0.5, 14, 5, 18, 20), is('class', 'motorway'), {
		minzoom: 4,
	}),
	line('rail', ROAD, QUIET, byZoom(7, 0.4, 12, 1.2, 18, 3), is('class', 'rail', 'transit')),
	// Sleepers.
	line('rail-ties', ROAD, QUIET, byZoom(12, 3.5, 18, 11), is('class', 'rail', 'transit'), {
		minzoom: 12,
		dash: [0.25, 2],
	}),
	line(
		'state',
		'boundary',
		'#4a5060',
		byZoom(4, 0.6, 12, 1.5),
		['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
		{ minzoom: 4, dash: [3, 3] },
	),
	line('country', 'boundary', '#6b7385', byZoom(1, 0.6, 12, 2.5), [
		'all',
		['<=', ['get', 'admin_level'], 2],
		['!=', ['get', 'maritime'], 1],
	]),
	label('stream-name', 'waterway', '#8fb0c2', byZoom(12, 10, 18, 14), {
		minzoom: 12,
		alongLine: true,
	}),
	label('water-name', 'water_name', '#8fb0c2', byZoom(2, 10, 14, 14), {
		filter: ['==', ['geometry-type'], 'Point'],
	}),
	label('road-name', 'transportation_name', QUIET, byZoom(13, 10, 18, 14), {
		minzoom: 13,
		alongLine: true,
	}),
	label('hamlet', 'place', QUIET, byZoom(12, 10.5, 16, 14), {
		minzoom: 12,
		filter: is('class', 'hamlet', 'suburb', 'quarter', 'neighbourhood', 'isolated_dwelling'),
	}),
	label('village', 'place', '#a9adb5', byZoom(9, 10.5, 15, 15), {
		minzoom: 9,
		filter: is('class', 'village'),
	}),
	label('town', 'place', PLACE, byZoom(6, 10.5, 14, 17), {
		minzoom: 6,
		filter: is('class', 'town'),
	}),
	label('city', 'place', PLACE, byZoom(3, 10.5, 12, 20), {
		minzoom: 3,
		maxzoom: 15,
		filter: is('class', 'city'),
	}),
	label('country-name', 'place', QUIET, byZoom(1, 10, 6, 17), {
		maxzoom: 7,
		filter: is('class', 'country'),
	}),
]

const isSelected: ExpressionSpecification = ['get', 'selected']
const SHAPE_LAYOUT = { 'line-join': 'round', 'line-cap': 'round' } as const
const shapeLayers = (color: string): LayerSpecification[] => [
	{
		id: SHAPE_FILL,
		type: 'fill',
		source: SHAPE_SOURCE,
		filter: ['==', ['geometry-type'], 'Polygon'],
		paint: { 'fill-color': color, 'fill-opacity': ['case', isSelected, 0.3, 0.15] },
	},
	{
		id: 'shape-casing',
		type: 'line',
		source: SHAPE_SOURCE,
		layout: SHAPE_LAYOUT,
		paint: { 'line-color': LAND, 'line-width': ['case', isSelected, 8, 6] },
	},
	{
		id: SHAPE_LINE,
		type: 'line',
		source: SHAPE_SOURCE,
		layout: SHAPE_LAYOUT,
		paint: { 'line-color': color, 'line-width': ['case', isSelected, 5, 3] },
	},
]

/** Shapes lie over the land and under all names. */
const FIRST_NAME = LAYERS.findIndex((l) => l.type === 'symbol')

/** `accent` colours the shapes. */
export const mapStyle = (accent: string): StyleSpecification => ({
	version: 8,
	glyphs: `${MAP_ORIGIN}/fonts/{fontstack}/{range}.pbf`,
	sources: {
		[BASE_SOURCE]: { type: 'vector', url: `${MAP_ORIGIN}/planet` },
		[SHAPE_SOURCE]: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
	},
	layers: [...LAYERS.slice(0, FIRST_NAME), ...shapeLayers(accent), ...LAYERS.slice(FIRST_NAME)],
})
