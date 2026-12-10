import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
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

/** Writes .br and .gz next to every compressible file of the build; the backend picks one by Accept-Encoding (Tailscale Serve passes encoded responses through). */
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

export default defineConfig({
	server: {
		port: 3000,
		strictPort: true,
		proxy: Object.fromEntries(BACKEND_PATHS.map((path) => [path, BACKEND])),
	},
	resolve: { alias: { '~': fileURLToPath(new URL('./src', import.meta.url)) } },
	build: {
		rolldownOptions: {
			output: {
				codeSplitting: {
					groups: [
						// Zod and src/lib/zod-config.ts share one chunk, so `jitless` is set the moment Zod loads.
						// Otherwise a shared chunk that creates schemas at load (lib/item-types/fields.ts) can run before the entry's z.config() and trip the CSP (no 'unsafe-eval').
						{
							name: 'zod',
							test: /[\\/]node_modules[\\/]zod[\\/]|[\\/]src[\\/]lib[\\/]zod-config\.ts$/,
						},
						// All German strings in one chunk (packages/shared/src/paraglide/messages/), cached for good, instead of bits of it in every route chunk.
						{
							name: 'messages',
							test: /[\\/]paraglide[\\/]messages[\\/]/,
						},
					],
				},
			},
		},
	},
	plugins: [
		paraglideVitePlugin({
			// Messages live in packages/shared (the backend renders some of them too).
			project: '../packages/shared/project.inlang',
			outdir: '../packages/shared/src/paraglide',
			strategy: ['baseLocale'],
			// Plain files in dev and build alike: the backend imports the same output (bun runs and bundles it without this plugin).
			outputStructure: 'locale-modules',
		}),
		// File routes in src/routes, one lazily loaded chunk per route.
		tanstackRouter({ target: 'solid', autoCodeSplitting: true }),
		// Per-icon imports for @tabler/icons-solidjs; without it dev loads all ~6000 icon modules. Must come before viteSolid().
		tablerIcons(),
		viteSolid(),
		htmlMessages(),
		precompress(),
	],
})
