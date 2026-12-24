// Builds the production executable dist/hausmeister (what the image runs; subcommands in src/main.ts) and the native libraries it loads, dist/node_modules/@img.
//
// 1. Bundles src/main.ts to dist/main.js. ArkType's plugin builds every Type at build time into a standalone validator on arktype/runtime, so the parser doesn't ship and nothing compiles at runtime (options in ark.json).
// 2. Compiles that bundle ahead of time to machine code (`bun compile`, experimental). It starts from the bundle, not from src: the AOT build type checks what it compiles, and the precompiled validators are untyped JavaScript that would erase the types the rest of the program infers from them. JavaScript isn't type checked; the compiler follows values through it instead.
//
// `--jit` builds step 2 without AOT (the bundle runs on the JIT inside the executable), to compare or to fall back.
// `--explain` prints what the compiler couldn't optimize (https://bun.com/docs/compiler/explain).
import { cpSync, globSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join } from 'node:path'
import { precompile } from '@ark/aot/unplugin'

const aot = !process.argv.includes('--jit')
const explain = process.argv.includes('--explain')

rmSync('dist', { recursive: true, force: true })

function report(step: string, result: Bun.BuildOutput) {
	for (const log of result.logs) console.error(log)
	if (!result.success) {
		console.error(`build: ${step} failed`)
		process.exit(1)
	}
}

/**
 * sharp's JavaScript is compiled in, but its addon and libvips stay files in node_modules/@img beside the executable.
 * Embedded, Bun would unpack them to /tmp to load them, which deploy/compose.yaml mounts noexec. Nothing else comes from disk, so the build needs no `aotAllowCodeFromDisk`.
 */
const sharpNative: Bun.BunPlugin = {
	name: 'sharp-native',
	setup(build) {
		// The CommonJS entry: the ES module one finds the addon through createRequire(), which the JIT build doesn't follow.
		build.onResolve({ filter: /^sharp$/ }, () => ({
			path: createRequire(import.meta.url).resolve('sharp'),
		}))
		build.onLoad({ filter: /[\\/]@img[\\/]sharp-[^\\/]+[\\/]index\.cjs$/ }, ({ path }) => {
			const dir = dirname(path)
			const [addon] = globSync('lib/*.node', { cwd: dir })
			if (!addon) throw new Error(`No sharp addon in ${dir}`)
			// The addon finds libvips through its relative RUNPATH, so both keep their layout.
			for (const pkg of globSync('sharp-*', { cwd: dirname(dir) })) {
				cpSync(join(dirname(dir), pkg), join('dist/node_modules/@img', pkg), {
					recursive: true,
					dereference: true,
				})
			}
			const file = join('node_modules/@img', basename(dir), addon)
			return {
				loader: 'js',
				contents: `const { dirname, join } = require('node:path')
process.dlopen(module, join(dirname(process.execPath), ${JSON.stringify(file)}))`,
			}
		})
	},
}

const started = performance.now()
report(
	'bundle',
	await Bun.build({
		entrypoints: ['src/main.ts'],
		outdir: 'dist',
		target: 'bun',
		// Resolved in step 2, where `sharpNative` applies.
		external: ['sharp'],
		// Leaves out the checks validators make in development.
		conditions: ['production'],
		plugins: [precompile.bun()],
	}),
)

report(
	'compile',
	await Bun.build({
		entrypoints: ['dist/main.js'],
		minify: true,
		plugins: [sharpNative],
		compile: {
			outfile: 'dist/hausmeister',
			aot,
			// Omit function bodies from Function.prototype.toString() while retaining stack traces.
			...(aot && { functionSource: false }),
			...(aot && explain && { explain: ['text'] }),
			// The validators are precompiled and nothing else needs eval (as the CSP forbids it in the browser).
			// "strict" also refuses JavaScript from disk.
			disallowCodeGenerationFromStrings: 'strict',
			// Configuration comes from the environment only.
			autoloadDotenv: false,
			autoloadBunfig: false,
		},
	}),
)
console.log(
	`build: dist/hausmeister (${aot ? 'AOT' : 'JIT'}) in ${((performance.now() - started) / 1000).toFixed(1)} s`,
)
