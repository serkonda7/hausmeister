// Use ArkType directly in `bun run dev` to avoid precompiling the entire import graph
// on every watch restart. Drizzle Kit also needs synchronous schema imports.
// The production bundle uses its own plugin in scripts/build.ts.
if (!['dev', 'db:generate'].includes(process.env.npm_lifecycle_event ?? '')) {
	const { precompile } = await import('@ark/aot/bun')
	Bun.plugin(precompile())
}

export {}
