import 'shared/src/arktype.config'
import { type } from 'arktype'

// Server configuration. Read once, validated with ArkType.
// Dev gets sensible defaults; production refuses to start without a real secret.

const DEV_SECRET = 'dev-only-insecure-secret-change-me-0123456789'

const schema = type({
	ACCESS_MODE: "'tailnet' | 'public' = 'tailnet'",
	NODE_ENV: "'development' | 'production' | 'test' = 'development'",
	ORIGIN: type('string.url')
		.pipe((v) => new URL(v).origin)
		.default('http://localhost:3000'),
	DATABASE_PATH: "string > 0 = './data/db/app.sqlite'",
	UPLOAD_DIR: "string > 0 = './data/uploads'",
	/** Compose passes unset optionals as "" (e.g. `${SMTP_URL:-}`); treat that as missing. */
	'BETTER_AUTH_SECRET?': type('string').pipe((v) => v || undefined),
	PORT: type('string').pipe(Number).to('number.safe & number.integer > 0').default('3000'),
	HOST: "string > 0 = '0.0.0.0'",
	/** The built SPA, served in production (the image copies frontend/dist here). */
	PUBLIC_DIR: "string > 0 = '../frontend/dist'",
	/** ISBN auto-fill asks DNB / Open Library / Google Books; "off" keeps every lookup local. */
	ISBN_LOOKUP: type('string | undefined')
		.pipe((v): 'off' | 'on' => (v === 'off' ? 'off' : 'on'))
		.default(undefined),
})

export type Env = Omit<typeof schema.infer, 'BETTER_AUTH_SECRET'> & {
	BETTER_AUTH_SECRET: string
	isProduction: boolean
}

/** Pure parser. Throws on invalid configuration. */
function parseEnv(source: Record<string, string | undefined>): Env {
	const e = schema(source)
	if (e instanceof type.errors) {
		throw new Error(`Invalid environment:\n${e.summary}`)
	}
	const isProduction = e.NODE_ENV === 'production'
	let secret = e.BETTER_AUTH_SECRET
	if (!secret) {
		if (isProduction) {
			throw new Error('BETTER_AUTH_SECRET must be set in production.')
		}
		secret = DEV_SECRET
	}
	if (isProduction && secret.length < 32) {
		throw new Error('BETTER_AUTH_SECRET must be at least 32 characters.')
	}
	return { ...e, BETTER_AUTH_SECRET: secret, isProduction }
}

let cached: Env | undefined

/** The validated environment of this process (cached). */
export function getEnv(): Env {
	cached ??= parseEnv(process.env)
	return cached
}
