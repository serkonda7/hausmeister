// Entry of the production executable (scripts/build.ts compiles it ahead of time).
// The image has no bun, so the operator commands are subcommands of the same binary:
//
//   hausmeister                        serves the app (src/server.ts)
//   hausmeister healthcheck [--print]  exits 0 when /health answers ok; --print writes its body
//   hausmeister create-admin-invite    see scripts/create-admin-invite.ts
//   hausmeister count <boots|items>    row count, read-only (deploy/restore-test.sh)
//   hausmeister verify-uploads         checks a restored backup, see scripts/verify-uploads.ts (deploy/restore-test.sh)
//   hausmeister selftest               loads the sharp addon from disk and encodes an image (image build)
//
// Development keeps `bun src/server.ts` and the `bun run` scripts.
const [command, ...args] = process.argv.slice(2)

switch (command) {
	case undefined:
	case 'serve':
		await import('./server')
		break
	case 'healthcheck': {
		const { healthcheck } = await import('../scripts/healthcheck')
		await healthcheck(args.includes('--print'))
		break
	}
	case 'create-admin-invite': {
		const { main } = await import('../scripts/create-admin-invite')
		main(args)
		break
	}
	case 'count': {
		const { countRows } = await import('../scripts/create-admin-invite')
		console.log(countRows(args[0] ?? ''))
		break
	}
	case 'verify-uploads': {
		const { verifyUploads } = await import('../scripts/verify-uploads')
		await verifyUploads(args)
		break
	}
	case 'selftest': {
		const { default: sharp } = await import('sharp')
		const background = '#fff'
		await sharp({ create: { width: 2, height: 2, channels: 3, background } })
			.webp()
			.toBuffer()
		console.log(`sharp ${sharp.versions.sharp} ok`)
		break
	}
	default:
		console.error(`hausmeister: unknown command ${command}`)
		process.exit(64)
}

export {}
