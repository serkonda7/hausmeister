import { fileURLToPath } from 'node:url'
import { paraglideVitePlugin } from '@inlang/paraglide-js'

import { tanstackStart } from '@tanstack/solid-start/plugin/vite'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'
import viteSolid from 'vite-plugin-solid'

// NITRO_OUTPUT_DIR builds somewhere other than .output (a second build never
// clobbers the shared .output).
const outDir = process.env.NITRO_OUTPUT_DIR

export default defineConfig({
	server: { port: 3000 },
	resolve: { alias: { '~': fileURLToPath(new URL('./src', import.meta.url)) } },
	environments: {
		client: {
			build: {
				rolldownOptions: {
					output: {
						// Zod and src/lib/zod-config.ts share one chunk, so `jitless` is set the moment Zod loads.
						// Otherwise a shared chunk that creates schemas at load (lib/item-types/fields.ts) can run before the entry's z.config() and trip the CSP (no 'unsafe-eval').
						codeSplitting: {
							groups: [
								{
									name: 'zod',
									test: /[\\/]node_modules[\\/]zod[\\/]|[\\/]src[\\/]lib[\\/]zod-config\.ts$/,
								},
								// Paraglide emits one module per message, and every message shared by two routes became its own tiny chunk (dozens of requests per page).
								// All German strings in one chunk instead: about 15 kB compressed, cached for good.
								{
									name: 'messages',
									test: /virtual:paraglide[\\/][^\\/]+[\\/]messages[\\/]/,
								},
							],
						},
					},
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
		}),

		// CSRF is checked for every request in src/server.ts (backend/src/http/csrf.ts).
		tanstackStart({ serverFns: { disableCsrfMiddlewareWarning: true } }),
		nitro({
			preset: 'bun',
			plugins: [fileURLToPath(new URL('../backend/src/startup.ts', import.meta.url))],
			// Ships .br/.gz next to each asset; the server picks one by Accept-Encoding (Tailscale Serve passes encoded responses through).
			compressPublicAssets: { gzip: true, brotli: true },
			...(outDir ? { output: { dir: outDir }, buildDir: `${outDir}/.nitro` } : {}),
		}),
		viteSolid({ ssr: true }),
	],
})
