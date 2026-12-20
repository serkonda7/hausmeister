// Loaded directly by main.tsx in development. The '-' prefix keeps it out of the route tree.
import { SegmentedControl } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { createSignal } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { FormRow } from '~/components/ui/form-row'
import { Input } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { PageHeader } from '~/components/ui/page-header'
import { Pill } from '~/components/ui/pill'
import { QueryStatus } from '~/components/ui/query-status'
import { Textarea } from '~/components/ui/textarea'
import { showToast, Toaster } from '~/components/ui/toast'

export default function Showcase() {
	document.title = m.dev_ui_title()
	const [open, setOpen] = createSignal(false)
	const [name, setName] = createSignal('')
	const [disabled, setDisabled] = createSignal(false)
	const [state, setState] = createSignal('empty')
	const close = () => setOpen(false)
	function save() {
		close()
		showToast({ variant: 'success', title: m.dev_ui_saved() })
	}
	return (
		<main class="shell-main stack gap-4">
			<PageHeader title={m.dev_ui_title()} description={m.dev_ui_intro()}>
				<Button onClick={() => setOpen(true)}>{m.dev_ui_dialog()}</Button>
			</PageHeader>
			<section class="page-section">
				<h2 class="section-title">{m.dev_ui_actions()}</h2>
				<div class="cluster">
					<Button onClick={save}>{m.common_save()}</Button>
					<Button variant="outline" onClick={() => setOpen(true)}>
						{m.dev_ui_dialog()}
					</Button>
					<Button variant="secondary" disabled>
						{m.dev_ui_disabled()}
					</Button>
					<Button variant="destructive" onClick={() => setName('')}>
						{m.common_remove_named({ label: m.contacts_field_name() })}
					</Button>
				</div>
			</section>
			<section class="page-section inline-fields">
				<div class="split">
					<h2 class="section-title">{m.dev_ui_fields()}</h2>
					<Checkbox
						checked={disabled()}
						onChange={setDisabled}
						label={m.dev_ui_disabled()}
					/>
				</div>
				<FormRow
					id="demo-name"
					label={m.contacts_field_name()}
					required
					hint={m.dev_ui_name_hint()}
					error={name().trim() ? undefined : m.contacts_error_name()}
				>
					{(attrs) => (
						<Input
							{...attrs}
							value={name()}
							disabled={disabled()}
							onInput={(e) => setName(e.currentTarget.value)}
						/>
					)}
				</FormRow>
				<FormRow id="demo-notes" label={m.contacts_field_notes()}>
					{(attrs) => <Textarea {...attrs} rows={2} disabled={disabled()} />}
				</FormRow>
			</section>
			<section class="page-section">
				<div class="split">
					<h2 id="states" class="section-title">
						{m.dev_ui_states()}
					</h2>
					<SegmentedControl
						name="state"
						labelledBy="states"
						options={[
							{ value: 'empty', label: m.dev_ui_empty() },
							{ value: 'pending', label: m.dev_ui_pending() },
							{ value: 'error', label: m.dev_ui_error() },
						]}
						value={state()}
						onChange={setState}
					/>
				</div>
				<QueryStatus
					pending={state() === 'pending'}
					error={state() === 'error' ? m.dev_ui_failure() : undefined}
					empty={m.common_no_matches()}
				/>
				<div class="cluster">
					<Pill variant="neutral">{m.dev_ui_empty()}</Pill>
					<Pill tone="success">{m.dev_ui_saved()}</Pill>
					<Pill tone="destructive">{m.dev_ui_error()}</Pill>
				</div>
			</section>
			<Modal open={open()} onClose={close} title={m.dev_ui_title()}>
				<p>{m.dev_ui_intro()}</p>
				<DialogActions onCancel={close}>
					<Button onClick={save}>{m.common_save()}</Button>
				</DialogActions>
			</Modal>
			<Toaster />
		</main>
	)
}
