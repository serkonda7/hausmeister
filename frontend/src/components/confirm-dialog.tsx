import { createSignal, createUniqueId, type JSX } from 'solid-js'
import { Button } from '~/components/ui/button'
import { DialogActions } from '~/components/ui/dialog-actions'
import { Modal } from '~/components/ui/modal'

/**
 * A button that asks before it acts:
 *   <ConfirmButton label="Löschen" question="Wirklich löschen?" onConfirm={…} destructive />
 */
type ConfirmProps = {
	label: string
	question: string
	confirmLabel?: string
	onConfirm: () => unknown
	destructive?: boolean
}

export function ConfirmButton(
	props: ConfirmProps & {
		size?: 'sm' | 'default' | 'icon'
		variant?: 'outline' | 'ghost' | 'destructive'
		ariaLabel?: string
		children?: JSX.Element
	},
) {
	const [open, setOpen] = createSignal(false)
	return (
		<>
			<Button
				variant={props.variant ?? 'outline'}
				size={props.size ?? 'sm'}
				aria-label={props.ariaLabel}
				title={props.size === 'icon' ? props.label : undefined}
				onClick={() => setOpen(true)}
			>
				{props.children ?? props.label}
			</Button>
			<ConfirmDialog
				label={props.label}
				question={props.question}
				confirmLabel={props.confirmLabel}
				onConfirm={props.onConfirm}
				destructive={props.destructive}
				open={open()}
				onClose={() => setOpen(false)}
			/>
		</>
	)
}

/** A confirmation dialog for actions whose trigger is provided by the caller. */
export function ConfirmDialog(props: ConfirmProps & { open: boolean; onClose: () => void }) {
	const [busy, setBusy] = createSignal(false)
	const questionId = createUniqueId()
	async function confirm() {
		setBusy(true)
		try {
			await props.onConfirm()
		} finally {
			setBusy(false)
			props.onClose()
		}
	}
	return (
		<Modal
			role="alertdialog"
			open={props.open}
			onClose={props.onClose}
			title={props.label}
			describedBy={questionId}
			footer={
				<DialogActions onCancel={props.onClose}>
					<Button
						variant={props.destructive ? 'destructive' : 'default'}
						disabled={busy()}
						onClick={confirm}
					>
						{props.confirmLabel ?? props.label}
					</Button>
				</DialogActions>
			}
		>
			<p id={questionId} class="hint">
				{props.question}
			</p>
		</Modal>
	)
}
