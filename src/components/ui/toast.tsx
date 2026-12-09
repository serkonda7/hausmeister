import { createSignal, For, Show } from 'solid-js'
import { cn } from '~/lib/cn'
import { m } from '~/paraglide/messages'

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
		<div
			id={REGION_ID}
			popover="manual"
			class="pointer-events-none fixed inset-x-0 top-auto bottom-0 m-0 mx-auto w-full max-w-md overflow-visible border-0 bg-transparent p-0 text-foreground"
		>
			<ol class="flex flex-col gap-2 p-4" aria-live="polite">
				<For each={toasts()}>
					{(t) => (
						<li
							role={t.variant === 'error' ? 'alert' : 'status'}
							class={cn(
								'hm-animate-slide pointer-events-auto flex items-start justify-between gap-3 rounded-md border bg-background p-4 shadow-lg',
								t.variant === 'error' && 'border-destructive text-destructive',
								t.variant === 'success' && 'border-success',
							)}
						>
							<div class="grid gap-1">
								<div class="text-sm font-semibold">{t.title}</div>
								<Show when={t.description}>
									<div class="text-sm opacity-90">{t.description}</div>
								</Show>
							</div>
							<button
								type="button"
								class="opacity-70 hover:opacity-100"
								aria-label={m.common_close()}
								onClick={() => dismiss(t.id)}
							>
								✕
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
