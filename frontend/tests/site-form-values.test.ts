// The value logic of the site form: lists, their changes and the empty date.
import { expect, test } from 'bun:test'
import {
	changedKeys,
	emptySiteValues,
	pickSecurity,
	siteInput,
	type SiteValues,
} from '~/components/sites/site-form-values'

const values = (patch: Partial<SiteValues>): SiteValues => ({ ...emptySiteValues(), ...patch })

test('lists count as changed by content, not by identity or order', () => {
	const before = values({ hazards: ['collapse', 'fall'], security: ['cameras'] })
	expect(
		changedKeys(before, values({ hazards: ['fall', 'collapse'], security: ['cameras'] })),
	).toEqual([])
	expect(changedKeys(before, values({ hazards: ['collapse'] }))).toEqual(['hazards', 'security'])
})

test('"none" and the other kinds of security replace each other', () => {
	expect(pickSecurity(['cameras', 'alarm'], ['cameras', 'alarm', 'none'])).toEqual(['none'])
	expect(pickSecurity(['none'], ['none', 'guards'])).toEqual(['guards'])
	expect(pickSecurity(['guards'], ['guards', 'cameras'])).toEqual(['cameras', 'guards'])
	expect(pickSecurity([], ['none'])).toEqual(['none'])
	expect(pickSecurity(['none'], [])).toEqual([])
})

test('emptied fields are sent as null and an empty list', () => {
	expect(siteInput(values({}), ['checkedOn', 'usage', 'hazards', 'security'])).toEqual({
		checkedOn: null,
		usage: null,
		hazards: [],
		security: [],
	})
	expect(siteInput(values({ checkedOn: '2026-05-01' }), ['checkedOn'])).toEqual({
		checkedOn: '2026-05-01',
	})
})
