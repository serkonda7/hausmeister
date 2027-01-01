// The HTTP app: every request the server answers goes through here.
//
//   /api/auth/*                         Better Auth (allowlisted, sign-in lockout: auth/handler.ts)
//   /api/rpc/<namespace>.<name>         the UI's procedures (rpc/router.ts)
//   /api/v1/me                          the caller's AuthCtx
//   /api/mcp                            MCP server for AI clients, bearer tokens only (mcp/server.ts)
//   /api/v1/items/:itemId/attachments   multipart upload (attachments/upload.ts)
//   /api/v1/type-icons                  upload of an item type icon (item-types/icon-upload.ts), /:name serves it
//   /files/:attachmentId                authorized downloads (attachments/serve.ts)
//   /api/v1/sites/:siteId/photos        multipart upload of a site photo (sites/upload.ts)
//   /files/sites/:photoId               authorized site photos (sites/serve.ts)
//   /api/v1/locations/:locationId/photos multipart upload of a location photo (locations/upload.ts)
//   /files/locations/:photoId           authorized location photos (locations/serve.ts)
//   /api/v1/bibliography/:entryId/document  upload of a scanned PDF, and
//   /files/bibliography/…               its authorized files (both bibliography/files.ts)
//   /files/shares/:token/:fileId        photos of a public link (shares/serve.ts)
//   /health                             public liveness (Docker healthcheck)
//   everything else                     the built SPA (production; in development Vite serves it and proxies the rest here)
//
// Cross-site writes are rejected (http/csrf.ts) and every answer gets the security headers, HTML additionally the CSP.
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { serveAttachment } from './attachments/serve'
import { getBlobStore } from './attachments/storage'
import { handleUploadRequest } from './attachments/upload'
import { getAuthHandler } from './auth/context'
import {
	handleDocumentUpload,
	serveDocumentPdf,
	serveDocumentZip,
	serveFigure,
	servePageScan,
} from './bibliography/files'
import { getDb } from './db/client'
import { healthStatus } from './db/stats'
import { getEnv } from './env'
import { applyCsp } from './http/csp'
import { isCrossSiteWrite } from './http/csrf'
import type { AppEnv } from './http/env'
import { errorResponse } from './http/errors'
import { requestTiming } from './http/request-timing'
import { requireAuth } from './http/require-auth'
import { serveSpa } from './http/static'
import { handleTypeIconUpload } from './item-types/icon-upload'
import { typeIconFile } from './item-types/service'
import { serveLocationPhoto } from './locations/serve'
import { handleLocationPhotoUpload } from './locations/upload'
import { handleMcp } from './mcp/server'
import { TOOLS } from './mcp/tools'
import { rpcRoutes } from './rpc/router'
import { serveSharedPhoto } from './shares/serve'
import { serveSitePhoto } from './sites/serve'
import { handlePhotoUploadRequest } from './sites/upload'

export function createApp(opts: { publicDir?: string } = {}) {
	const env = getEnv()
	const app = new Hono<AppEnv>()

	app.use(requestTiming)

	app.use(async (c, next) => {
		if (isCrossSiteWrite(c.req.raw, env.ORIGIN)) {
			c.res = Response.json({ error: 'Cross-site request' }, { status: 403 })
		} else {
			await next()
		}
		// Keep Bun.file responses intact. Only a response with immutable
		// headers (e.g. from fetch) needs a new wrapper around its body.
		try {
			c.res.headers.set('X-Content-Type-Options', 'nosniff')
		} catch {
			c.res = new Response(c.res.body, c.res)
			c.res.headers.set('X-Content-Type-Options', 'nosniff')
		}
		const h = c.res.headers
		h.set('Referrer-Policy', 'no-referrer')
		if (
			(c.req.path.startsWith('/api/') && !h.has('Cache-Control')) ||
			c.req.path.startsWith('/invite/') ||
			c.req.path.startsWith('/share/')
		) {
			h.set('Cache-Control', 'no-store')
		}
		// Public links are for the people they were sent to, not for search engines.
		if (c.req.path.startsWith('/share/') || c.req.path.startsWith('/files/shares/')) {
			h.set('X-Robots-Tag', 'noindex, nofollow')
		}
		h.set('X-Frame-Options', 'DENY')
		// HSTS without includeSubDomains/preload.
		if (env.ORIGIN.startsWith('https://'))
			h.set('Strict-Transport-Security', 'max-age=31536000')
		if (env.isProduction) applyCsp(h)
	})

	// Keep public JSON requests small, including chunked bodies. Uploads have their own cap.
	const smallBody = bodyLimit({
		maxSize: 64 * 1024,
		onError: (c) => c.json({ error: 'PAYLOAD_TOO_LARGE' }, 413),
	})
	app.use('/api/auth/*', smallBody)
	app.use('/api/rpc/:path', (c, next) => {
		const key = c.req.param('path').split('.')[0]
		return key === 'auth' || key === 'invites' || key === 'shares' ? smallBody(c, next) : next()
	})

	app.on(['GET', 'POST'], '/api/auth/*', (c) => getAuthHandler()(c.req.raw))

	app.route('/api/rpc', rpcRoutes)

	app.get('/api/v1/me', requireAuth(), (c) => {
		return c.json(c.var.ctx)
	})

	app.post(
		'/api/mcp',
		bodyLimit({
			maxSize: 1024 * 1024,
			onError: (c) => c.json({ error: 'PAYLOAD_TOO_LARGE' }, 413),
		}),
		(c) => handleMcp(getDb(), c.req.raw, TOOLS),
	)
	// No stream to open (GET) and no session to end (DELETE).
	app.all('/api/mcp', (c) => c.json({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'POST' }))

	app.get('/api/v1/type-icons/:name', requireAuth(), (c) => {
		const icon = typeIconFile(getDb(), c.req.param('name'))
		return c.body(icon.body, 200, {
			'Content-Type': icon.mime,
			'Cache-Control': 'private, max-age=86400',
			'Content-Security-Policy': "default-src 'none'",
		})
	})

	// Multipart `file` (one image or SVG). 201 { icon }, the name to save on a type.
	app.post('/api/v1/type-icons', requireAuth(), (c) =>
		handleTypeIconUpload(getDb(), c.var.ctx, c.req.raw),
	)

	// Multipart `file` + `kind` (one file). 201 { attachment } or { error: "ATTACHMENTS_…" | … }.
	app.post('/api/v1/items/:itemId/attachments', requireAuth(), (c) =>
		handleUploadRequest(getDb(), c.var.ctx, getBlobStore(), c.req.raw, c.req.param('itemId')),
	)

	// [?size=thumb][&download=1]. 404 for unknown ids, invisible items and receipts below `edit`.
	app.get('/files/:attachmentId', requireAuth(), (c) =>
		serveAttachment(getDb(), c.var.ctx, getBlobStore(), c.req.raw, c.req.param('attachmentId')),
	)

	// Multipart `file` (one photo). 201 { photo }.
	app.post('/api/v1/sites/:siteId/photos', requireAuth(), (c) =>
		handlePhotoUploadRequest(
			getDb(),
			c.var.ctx,
			getBlobStore(),
			c.req.raw,
			c.req.param('siteId'),
		),
	)

	// [?size=thumb]. Authorized through the site, 404 otherwise.
	app.get('/files/sites/:photoId', requireAuth(), (c) =>
		serveSitePhoto(getDb(), c.var.ctx, getBlobStore(), c.req.raw, c.req.param('photoId')),
	)

	// Multipart `file` (one photo). 201 { photo }.
	app.post('/api/v1/locations/:locationId/photos', requireAuth(), (c) =>
		handleLocationPhotoUpload(
			getDb(),
			c.var.ctx,
			getBlobStore(),
			c.req.raw,
			c.req.param('locationId'),
		),
	)

	// [?size=thumb]. Authorized through the location, 404 otherwise.
	app.get('/files/locations/:photoId', requireAuth(), (c) =>
		serveLocationPhoto(getDb(), c.var.ctx, getBlobStore(), c.req.raw, c.req.param('photoId')),
	)

	// ?script=roman|fraktur&name=…, the PDF as the body. 201 { document }.
	app.post('/api/v1/bibliography/:entryId/document', requireAuth(), (c) =>
		handleDocumentUpload(getDb(), c.var.ctx, getBlobStore(), c.req.raw, c.req.param('entryId')),
	)

	// Authorized through the bibliography entry, 404 otherwise.
	app.get('/files/bibliography/pages/:pageId', requireAuth(), (c) =>
		servePageScan(getDb(), c.var.ctx, getBlobStore(), c.req.raw, c.req.param('pageId')),
	)
	app.get('/files/bibliography/figures/:figureId', requireAuth(), (c) =>
		serveFigure(getDb(), c.var.ctx, getBlobStore(), c.req.raw, c.req.param('figureId')),
	)
	app.get('/files/bibliography/documents/:documentId/pdf', requireAuth(), (c) =>
		serveDocumentPdf(getDb(), c.var.ctx, getBlobStore(), c.req.raw, c.req.param('documentId')),
	)
	app.get('/files/bibliography/documents/:documentId/zip', requireAuth(), (c) =>
		serveDocumentZip(getDb(), c.var.ctx, getBlobStore(), c.req.param('documentId')),
	)

	// [?size=thumb]. Public: authorized by the link, and its unlock cookie when it has a password.
	app.get('/files/shares/:token/:fileId', (c) =>
		serveSharedPhoto(
			getDb(),
			getBlobStore(),
			c.req.raw,
			c.req.param('token'),
			c.req.param('fileId'),
		),
	)

	// Public, unauthenticated: only `ok` and `boots` (see healthStatus). The Docker healthcheck reads the status code, deploy/restore-test.sh both fields.
	app.get('/health', (c) => {
		try {
			return c.json(healthStatus(getDb()))
		} catch (err) {
			console.error('health check failed', err)
			return c.json({ ok: false }, 503)
		}
	})

	if (opts.publicDir) app.use(serveSpa(opts.publicDir))

	app.notFound((c) => c.json({ error: 'NOT_FOUND' }, 404))
	app.onError((err) => errorResponse(err))

	return app
}
