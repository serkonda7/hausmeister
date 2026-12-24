// The base map comes straight from OpenFreeMap (OpenStreetMap data, worldwide,
// no key or account): the browser loads tiles and label fonts from there. It is the
// only foreign origin the page's CSP allows (backend/src/http/csp.ts).
export const MAP_ORIGIN = 'https://tiles.openfreemap.org'
