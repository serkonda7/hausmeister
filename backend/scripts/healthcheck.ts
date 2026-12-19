// Docker healthcheck (`hausmeister healthcheck`, or `bun run healthcheck` in development): exits 0 when the app answers /health. `print` writes the answer to stdout (deploy/restore-test.sh reads it).
export async function healthcheck(print = false): Promise<never> {
	const port = process.env.PORT ?? '3000'
	try {
		const res = await fetch(`http://127.0.0.1:${port}/health`, {
			signal: AbortSignal.timeout(3000),
		})
		if (print) console.log(await res.text())
		process.exit(res.ok ? 0 : 1)
	} catch {
		process.exit(1)
	}
}

if (import.meta.main) await healthcheck(process.argv.includes('--print'))
