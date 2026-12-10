// Production only: serves the built SPA (frontend/dist, copied to PUBLIC_DIR in the image).
//  - Files below the directory, with a precompressed .br/.gz twin when the client accepts it (the Vite build writes them).
//  - /assets/* carry a content hash in their name and are cached for a year; everything else revalidates.
//  - Any other GET that wants HTML gets index.html, so the router in the browser can render deep links.
import { existsSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import type { MiddlewareHandler } from 'hono'

const IMMUTABLE = 'public, max-age=31536000, immutable'

function isFile(path: string): boolean {
	try {
		return statSync(path).isFile()
	} catch {
		return false
	}
}

function fileResponse(path: string, acceptEncoding: string, cacheControl: string): Response {
	const type = Bun.file(path).type
	const headers: Record<string, string> = {
		'Content-Type': type,
		'Cache-Control': cacheControl,
		Vary: 'Accept-Encoding',
	}
	for (const [encoding, ext] of [
		['br', '.br'],
		['gzip', '.gz'],
	] as const) {
		if (acceptEncoding.includes(encoding) && isFile(path + ext)) {
			return new Response(Bun.file(path + ext), {
				headers: { ...headers, 'Content-Encoding': encoding },
			})
		}
	}
	return new Response(Bun.file(path), { headers })
}

export function serveSpa(dir: string): MiddlewareHandler {
	const root = resolve(dir)
	const index = join(root, 'index.html')
	if (!existsSync(index)) throw new Error(`No built frontend at ${root} (index.html missing).`)

	return async (c, next) => {
		if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return next()
		const pathname = decodeURIComponent(new URL(c.req.url).pathname)
		if (pathname.startsWith('/api/') || pathname.startsWith('/files/')) return next()
		const acceptEncoding = c.req.header('accept-encoding') ?? ''
		const path = normalize(join(root, pathname))
		if ((path === root || path.startsWith(root + sep)) && pathname !== '/' && isFile(path)) {
			const hashed = pathname.startsWith('/assets/')
			return fileResponse(path, acceptEncoding, hashed ? IMMUTABLE : 'no-cache')
		}
		// Unknown files (a missing chunk after an upgrade, a typo'd asset) stay 404 instead of turning into the page.
		if (extname(pathname) && !pathname.endsWith('.html')) return next()
		return fileResponse(index, acceptEncoding, 'no-cache')
	}
}
