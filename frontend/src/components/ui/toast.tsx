import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, Show } from 'solid-js'
import { cn } from '~/lib/cn'
import { Icon } from './icons'

const REGION_ID = 'toasts'
const DURATION = 5000
const LIMIT = 3

type ToastVariant = 'default' | 'success' | 'error'
type ToastData = { id: number; title: string; description?: string; variant?: ToastVariant }

const [toasts, setToasts] = createSignal<ToastData[]>([])
let nextId = 0

function dismiss(id: number) {
	setToasts((list) => list.filter((t) => t.id !== id))
}

/**
 * Mount once (the root layout does). The region is a manual popover, so it
 * sits in the top layer and toasts stay visible above open modals.
 */
export function Toaster() {
	return (
		<div id={REGION_ID} popover="manual" class="toast-region">
			<ol class="toast-list" aria-live="polite">
				<For each={toasts()}>
					{(t) => (
						<li
							role={t.variant === 'error' ? 'alert' : 'status'}
							class={cn(
								'toast',
								t.variant === 'error' && 'toast-error',
								t.variant === 'success' && 'toast-success',
							)}
						>
							<div class="stack gap-1">
								<div class="subheading">{t.title}</div>
								<Show when={t.description}>
									<div class="toast-description">{t.description}</div>
								</Show>
							</div>
							<button
								type="button"
								class="toast-close"
								aria-label={m.common_close()}
								onClick={() => dismiss(t.id)}
							>
								<Icon name="x" size={16} />
							</button>
						</li>
					)}
				</For>
			</ol>
		</div>
	)
}

/** (Re)opens the region so it is the topmost top-layer element, above any modal. */
function raiseRegion() {
	const region = document.getElementById(REGION_ID)
	try {
		if (region?.matches(':popover-open')) region.hidePopover()
		region?.showPopover()
	} catch {
		// No popover support: the region stays in the page below modals.
	}
}

/** Show a toast: `showToast({ title: m.saved(), variant: "success" })`. */
export function showToast(opts: { title: string; description?: string; variant?: ToastVariant }) {
	raiseRegion()
	const id = nextId++
	setToasts((list) => [...list, { id, ...opts }].slice(-LIMIT))
	setTimeout(() => dismiss(id), DURATION)
	return id
}
