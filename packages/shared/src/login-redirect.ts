/** A local destination, even after the browser normalizes slashes and dot segments. */
export function loginRedirect(path?: string): string {
	if (!path?.startsWith('/') || path.startsWith('//') || path.includes('\\')) return '/'
	const base = 'https://local.invalid'
	const url = URL.parse(path, base)
	if (
		!url ||
		url.origin !== base ||
		url.pathname.startsWith('//') ||
		url.pathname.startsWith('/login')
	)
		return '/'
	return url.pathname + url.search + url.hash
}
