// Record or change a visit.
import { isoDayInBerlin } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import type { SiteVisitRow } from 'shared/src/sites/types'
import { FormRow } from '~/components/ui/form-row'
import { Input } from '~/components/ui/input'
import { Textarea } from '~/components/ui/textarea'
import { rpc } from '~/lib/rpc'
import { field, FormDialog } from './form-dialog'
import { useSiteWrite } from './use-site-write'

type Props = {
	open: boolean
	onClose: () => void
	/** The site visited; may be missing while closed. */
	siteId?: string
	/** The visit to change. */
	visit?: SiteVisitRow
}

export function VisitDialog(props: Props) {
	const { write, busy } = useSiteWrite()

	async function submit(data: FormData) {
		const siteId = props.siteId
		if (!siteId) return false
		const fields = {
			visitedOn: field(data, 'visitedOn'),
			visitedAt: field(data, 'visitedAt') || null,
			companions: field(data, 'companions') || null,
			notes: field(data, 'notes') || null,
		}
		return write(
			async () =>
				props.visit
					? rpc.sites.updateVisit({ id: props.visit.id, ...fields })
					: rpc.sites.createVisit({ siteId, ...fields }),
			{ success: props.visit ? m.site_visit_saved() : m.site_visit_added() },
		)
	}

	return (
		<FormDialog
			open={props.open}
			onClose={props.onClose}
			title={props.visit ? m.site_visit_edit() : m.site_visit_add()}
			submitLabel={m.common_save()}
			busy={busy()}
			onSubmit={submit}
		>
			<Fields {...props} />
		</FormDialog>
	)
}

function Fields(props: Props) {
	const v = props.visit
	return (
		<>
			<FormRow id="visit-date" label={m.site_visit_date()} required>
				{(a) => (
					<Input
						{...a}
						type="date"
						name="visitedOn"
						value={v?.visitedOn ?? isoDayInBerlin()}
					/>
				)}
			</FormRow>
			<FormRow id="visit-time" label={m.site_visit_time()}>
				{(a) => <Input {...a} type="time" name="visitedAt" value={v?.visitedAt ?? ''} />}
			</FormRow>
			<FormRow id="visit-companions" label={m.site_companions()}>
				{(a) => (
					<Input {...a} name="companions" maxLength={200} value={v?.companions ?? ''} />
				)}
			</FormRow>
			<FormRow id="visit-notes" label={m.site_notes()}>
				{(a) => (
					<Textarea
						{...a}
						name="notes"
						rows={3}
						maxLength={5000}
						value={v?.notes ?? ''}
					/>
				)}
			</FormRow>
		</>
	)
}
