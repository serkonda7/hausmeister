import { createSignal, createUniqueId, type JSX } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Modal } from '~/components/ui/modal'
import { m } from '~/paraglide/messages'

/**
 * A button that asks before it acts:
 *   <ConfirmButton label="Löschen" question="Wirklich löschen?" onConfirm={…} destructive />
 */
export function ConfirmButton(props: {
	label: string
	question: string
	confirmLabel?: string
	onConfirm: () => unknown
	destructive?: boolean
	size?: 'sm' | 'default'
	variant?: 'outline' | 'ghost' | 'destructive'
	ariaLabel?: string
	children?: JSX.Element
}) {
	const [open, setOpen] = createSignal(false)
	const [busy, setBusy] = createSignal(false)
	const questionId = createUniqueId()
	async function confirm() {
		setBusy(true)
		try {
			await props.onConfirm()
		} finally {
			setBusy(false)
			setOpen(false)
		}
	}
	return (
		<>
			<Button
				variant={props.variant ?? 'outline'}
				size={props.size ?? 'sm'}
				aria-label={props.ariaLabel}
				onClick={() => setOpen(true)}
			>
				{props.children ?? props.label}
			</Button>
			<Modal
				open={open()}
				onClose={() => setOpen(false)}
				title={props.label}
				describedBy={questionId}
				footer={
					<>
						<Button variant="outline" onClick={() => setOpen(false)}>
							{m.common_cancel()}
						</Button>
						<Button
							variant={props.destructive ? 'destructive' : 'default'}
							disabled={busy()}
							onClick={confirm}
						>
							{props.confirmLabel ?? props.label}
						</Button>
					</>
				}
			>
				<p id={questionId} class="text-sm text-muted-foreground">
					{props.question}
				</p>
			</Modal>
		</>
	)
}
