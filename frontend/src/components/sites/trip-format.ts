import { formatIsoDay } from 'shared/src/format'

/** "18.10.2026" or "18.10.2026 – 19.10.2026". */
export const tripDates = (t: { startedOn: string; endedOn: string | null }) =>
	t.endedOn && t.endedOn !== t.startedOn
		? `${formatIsoDay(t.startedOn)} – ${formatIsoDay(t.endedOn)}`
		: formatIsoDay(t.startedOn)
