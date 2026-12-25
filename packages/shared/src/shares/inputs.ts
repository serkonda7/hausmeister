// Input schemas of the public link procedures.
import '../arktype.config'
import { type } from 'arktype'
import { idSchema } from '../items/inputs'
import { isoDate } from '../sites/inputs'
import { SHARE_PASSWORD_MAX, SHARE_PASSWORD_MIN } from './constants'

export const shareTargetInput = type({ kind: "'item' | 'site'", id: idSchema })

export const createShareInput = type({
	target: shareTargetInput,
	/** The last day it works (Europe/Berlin). */
	expiresOn: isoDate,
	'password?': `${SHARE_PASSWORD_MIN} <= string <= ${SHARE_PASSWORD_MAX}`,
	/** Items only. */
	'showDetails?': 'boolean',
})
export type CreateShareInput = typeof createShareInput.inferIn

export const shareIdInput = type({ id: idSchema })

const token = type('1 <= string <= 100')
export const openShareInput = type({ token })
export const unlockShareInput = type({ token, password: `string <= ${SHARE_PASSWORD_MAX}` })
