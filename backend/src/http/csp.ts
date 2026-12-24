// Content Security Policy for the app's HTML page (the SPA's index.html).
// The page loads only its own built scripts and styles: there is no inline script or <style>, no 'unsafe-inline' and no 'unsafe-eval'.
// /files/:id sends its own, stricter policy (attachments/serve.ts), which is kept.
//
// What the app uses, and where it is allowed:
//   own scripts, styles, fonts      'self'
//   photos and thumbnails           img-src 'self' (/files/:id)
//   uploader previews               img-src blob: (URL.createObjectURL)
//   camera capture                  <input capture>, no directive needed
//   base map tiles and fonts        connect-src, OpenFreeMap only (shared/src/maps.ts)
//   passkeys                        WebAuthn is not governed by CSP
// Only production sends it: in development the page comes from Vite's dev server, which injects inline scripts and styles for HMR.

import { MAP_ORIGIN } from 'shared/src/maps'

const CSP = [
	"default-src 'self'",
	"script-src 'self'",
	"style-src 'self'",
	// `style` attributes: rendered markup (tag colours, the nav grid, upload progress) and Solid at runtime (popover position, scroll lock).
	// Attributes cannot load or run anything; <style> and scripts stay strict.
	"style-src-attr 'unsafe-inline'",
	"img-src 'self' blob: data:",
	"media-src 'self' blob:",
	"font-src 'self'",
	`connect-src 'self' ${MAP_ORIGIN}`,
	"worker-src 'self'",
	"manifest-src 'self'",
	"object-src 'none'",
	"base-uri 'none'",
	"form-action 'self'",
	"frame-ancestors 'none'",
].join('; ')

/** Adds the policy to HTML responses that have none yet. */
export function applyCsp(headers: Headers) {
	const type = headers.get('content-type') ?? ''
	if (!type.startsWith('text/html') || headers.has('content-security-policy')) return
	headers.set('Content-Security-Policy', CSP)
}
