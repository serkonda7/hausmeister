// Builds the production executable dist/hausmeister (what the image runs; subcommands in src/main.ts).
//
// 1. Bundles src/main.ts to dist/main.js. ArkType's plugin builds every Type at build time into a standalone validator on arktype/runtime, so the parser doesn't ship and nothing compiles at runtime (options in ark.json).
// 2. Compiles that bundle ahead of time to machine code (`bun compile`, experimental). It starts from the bundle, not from src: the AOT build type checks what it compiles, and the precompiled validators are untyped JavaScript that would erase the types the rest of the program infers from them. JavaScript isn't type checked; the compiler follows values through it instead.
//
// `--jit` builds step 2 without AOT (the bundle runs on the JIT inside the executable), to compare or to fall back.
import { rmSync } from 'node:fs'
import { precompile } from '@ark/aot/unplugin'

const aot = !process.argv.includes('--jit')
// sharp loads native binaries next to its own files, so the image installs it as a package (Dockerfile) and the executable loads it from disk.
const external = ['sharp']

rmSync('dist', { recursive: true, force: true })

function report(step: string, result: Bun.BuildOutput) {
	for (const log of result.logs) console.error(log)
	if (!result.success) {
		console.error(`build: ${step} failed`)
		process.exit(1)
	}
}

const started = performance.now()
report(
	'bundle',
	await Bun.build({
		entrypoints: ['src/main.ts'],
		outdir: 'dist',
		target: 'bun',
		external,
		// Leaves out the checks validators make in development.
		conditions: ['production'],
		plugins: [precompile.bun()],
	}),
)

report(
	'compile',
	await Bun.build({
		entrypoints: ['dist/main.js'],
		external,
		minify: true,
		compile: {
			outfile: 'dist/hausmeister',
			aot,
			// Omit function bodies from Function.prototype.toString() while retaining stack traces.
			// Only `require('sharp')` loads code from disk (node_modules beside the executable).
			...(aot && { functionSource: false, aotAllowCodeFromDisk: true }),
			// The validators are precompiled and nothing else needs eval (as the CSP forbids it in the browser).
			disallowCodeGenerationFromStrings: true,
			// Configuration comes from the environment only.
			autoloadDotenv: false,
			autoloadBunfig: false,
		},
	}),
)
console.log(
	`build: dist/hausmeister (${aot ? 'AOT' : 'JIT'}) in ${((performance.now() - started) / 1000).toFixed(1)} s`,
)
