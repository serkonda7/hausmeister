// Production only: the built SPA is fixed for the lifetime of the server.
// Index the build once, including the .br/.gz twins written by Vite. Bun.file
// keeps the bodies on disk and lets Bun stream the selected file directly.
import { extname, join, resolve } from 'node:path'
import type { MiddlewareHandler } from 'hono'

const IMMUTABLE = 'public, max-age=31536000, immutable'

export function serveSpa(dir: string): MiddlewareHandler {
	const root = resolve(dir)
	const files = new Map<string, Bun.BunFile>()
	for (const name of new Bun.Glob('**/*').scanSync({ cwd: root, onlyFiles: true, dot: true })) {
		files.set(`/${name}`, Bun.file(join(root, name)))
	}
	const index = files.get('/index.html')
	if (!index) throw new Error(`No built frontend at ${root} (index.html missing).`)

	return async (c, next) => {
		if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return next()
		let path: string
		try {
			path = decodeURIComponent(new URL(c.req.url).pathname)
		} catch {
			return next()
		}
		if (path.startsWith('/api/') || path.startsWith('/files/')) return next()
		let file = files.get(path)
		if (!file) {
			// A missing chunk after an upgrade should get a 404, never the SPA.
			if (extname(path) && !path.endsWith('.html')) return next()
			path = '/index.html'
			file = index
		}
		const headers: Record<string, string> = {
			'Content-Type': file.type,
			'Cache-Control': path.startsWith('/assets/') ? IMMUTABLE : 'no-cache',
			Vary: 'Accept-Encoding',
		}
		const accept = c.req.header('accept-encoding') ?? ''
		const br = accept.includes('br') && files.get(`${path}.br`)
		const gz = !br && accept.includes('gzip') && files.get(`${path}.gz`)
		if (br || gz) headers['Content-Encoding'] = br ? 'br' : 'gzip'
		return new Response(br || gz || file, { headers })
	}
}
