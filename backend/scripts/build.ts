// Bundles the server to dist/ (what the image runs). ArkType's plugin builds every Type at build time into a standalone validator on arktype/runtime, so the parser doesn't ship (options in ark.json).
import { precompile } from '@ark/aot/unplugin'

const result = await Bun.build({
	entrypoints: ['src/server.ts'],
	outdir: 'dist',
	target: 'bun',
	// sharp loads native binaries, so the image installs it as a package (Dockerfile).
	external: ['sharp'],
	sourcemap: 'linked',
	// Leaves out the checks validators make in development.
	conditions: ['production'],
	plugins: [precompile.bun()],
})
for (const log of result.logs) console.error(log)
if (!result.success) process.exit(1)
