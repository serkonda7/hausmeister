import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { precompile } from '@ark/aot/unplugin'
import { paraglideVitePlugin } from '@inlang/paraglide-js'
import { tablerIcons } from '@serkonda7/solid-components/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import { defineConfig, type Plugin } from 'vite'
import viteSolid from 'vite-plugin-solid'

// The backend (Hono on Bun, backend/src/server.ts). In development Vite serves the SPA on :3000 and forwards these paths to it; in production the backend serves the build itself.
const BACKEND = 'http://127.0.0.1:3001'
const BACKEND_PATHS = ['/api', '/files', '/health']

const messages = JSON.parse(
	readFileSync(new URL('../packages/shared/messages/de.json', import.meta.url), 'utf8'),
) as Record<string, string>

const { version } = JSON.parse(
	readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string }

/** index.html is static: fills `%m.key%` placeholders from the German messages at build (and dev) time. */
function htmlMessages(): Plugin {
	return {
		name: 'hausmeister:html-messages',
		transformIndexHtml: (html) =>
			html.replace(/%m\.([a-z0-9_]+)%/g, (_, key: string) => {
				const text = messages[key]
				if (text === undefined) throw new Error(`index.html: unknown message ${key}`)
				return text
			}),
	}
}

/** Writes .br and .gz next to every compressible file of the build; the backend picks one by Accept-Encoding. */
function precompress(): Plugin {
	let outDir = ''
	return {
		name: 'hausmeister:precompress',
		apply: 'build',
		configResolved: (config) => {
			outDir = config.build.outDir
		},
		closeBundle() {
			const walk = (dir: string): string[] =>
				readdirSync(dir).flatMap((name) => {
					const path = join(dir, name)
					return statSync(path).isDirectory() ? walk(path) : [path]
				})
			for (const path of walk(outDir)) {
				if (!/\.(js|css|html|svg|json|txt|webmanifest)$/.test(path)) continue
				const data = readFileSync(path)
				if (data.length < 1024) continue
				writeFileSync(`${path}.gz`, gzipSync(data, { level: 9 }))
				writeFileSync(
					`${path}.br`,
					brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }),
				)
			}
		},
	}
}

// Vite and the backend build concurrently. Keep the split browser messages
// separate from the locale module used by Bun and typecheck.
const browserMessages = fileURLToPath(new URL('./node_modules/.cache/paraglide', import.meta.url))

export default defineConfig(({ command }) => ({
	define: { __APP_VERSION__: JSON.stringify(version) },
	server: {
		// SSH port forwards target IPv4 loopback even when localhost resolves to ::1 first.
		host: '127.0.0.1',
		port: 3000,
		strictPort: true,
		proxy: Object.fromEntries(BACKEND_PATHS.map((path) => [path, BACKEND])),
	},
	resolve: {
		alias: [
			{ find: '~', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
			// Both workspace imports and relative imports inside shared.
			...(command === 'build'
				? [
						{
							find: /^(?:shared\/src|\.{1,2})\/paraglide\/messages$/,
							replacement: join(browserMessages, 'messages.js'),
						},
					]
				: []),
		],
	},
	plugins: [
		paraglideVitePlugin({
			// Messages live in packages/shared (the backend renders some of them too).
			project: '../packages/shared/project.inlang',
			outdir: command === 'build' ? browserMessages : '../packages/shared/src/paraglide',
			strategy: ['baseLocale'],
			// Match shared:gen in dev so Vite leaves Bun's watched runtime untouched.
			isServer: command === 'serve' ? "typeof window === 'undefined'" : undefined,
			// Builds get one module per message, so each chunk carries only the strings it uses (the first load then needs a few dozen of ~1000).
			// Dev keeps one module per locale: a thousand message modules would be a thousand requests per page load.
			outputStructure: command === 'build' ? 'message-modules' : 'locale-modules',
			emitTsDeclarations: command === 'serve',
		}),
		// File routes in src/routes, one lazily loaded chunk per route.
		tanstackRouter({ target: 'solid', autoCodeSplitting: true }),
		// Builds every ArkType Type at build time into a standalone validator on arktype/runtime: no parser ships and nothing compiles at runtime (no eval under the CSP). Options in ark.json. Must come after the router plugin, which splits routes.
		precompile.vite(),
		// Per-icon imports for @tabler/icons-solidjs; without it dev loads all ~6000 icon modules. Must come before viteSolid().
		tablerIcons(),
		viteSolid(),
		htmlMessages(),
		precompress(),
	],
}))
