// Use ArkType directly in `bun run dev` to avoid precompiling the entire import graph
// on every watch restart. Other unbundled runs still check AOT compatibility.
// The production bundle uses its own plugin in scripts/build.ts.
if (process.env.npm_lifecycle_event !== 'dev') {
	const { precompile } = await import('@ark/aot/bun')
	Bun.plugin(precompile())
}

export {}
