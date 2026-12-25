// Limits and URLs of public links, shared by client and server. No ArkType here.
export const SHARE_DEFAULT_DAYS = 30
export const SHARE_MAX_DAYS = 365
export const SHARE_PASSWORD_MIN = 8
export const SHARE_PASSWORD_MAX = 128

/** Image URL of a photo behind a public link (or its WebP thumbnail). */
export const sharedPhotoUrl = (token: string, photoId: string, size?: 'thumb') =>
	`/files/shares/${encodeURIComponent(token)}/${encodeURIComponent(photoId)}${size ? `?size=${size}` : ''}`
