import { Toast, toaster } from '@kobalte/core/toast'
import { Show } from 'solid-js'
import { Portal } from 'solid-js/web'
import { cn } from '~/lib/cn'
import { m } from '~/paraglide/messages'

const REGION_ID = 'toasts'

/**
 * Mount once (the root layout does). The region is a manual popover, so it
 * sits in the top layer and toasts stay visible above open modals.
 */
export function Toaster() {
	return (
		<Portal>
			<div
				id={REGION_ID}
				popover="manual"
				class="pointer-events-none fixed inset-x-0 top-auto bottom-0 m-0 mx-auto w-full max-w-md overflow-visible border-0 bg-transparent p-0 text-foreground"
			>
				<Toast.Region duration={5000} limit={3} swipeDirection="down">
					<Toast.List class="flex flex-col gap-2 p-4 outline-none" />
				</Toast.Region>
			</div>
		</Portal>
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

type ToastVariant = 'default' | 'success' | 'error'

/** Show a toast: `showToast({ title: m.saved(), variant: "success" })`. */
export function showToast(opts: { title: string; description?: string; variant?: ToastVariant }) {
	raiseRegion()
	return toaster.show((props) => (
		<Toast
			toastId={props.toastId}
			class={cn(
				'hm-animate-slide pointer-events-auto flex items-start justify-between gap-3 rounded-md border bg-background p-4 shadow-lg',
				opts.variant === 'error' && 'border-destructive text-destructive',
				opts.variant === 'success' && 'border-success',
			)}
		>
			<div class="grid gap-1">
				<Toast.Title class="text-sm font-semibold">{opts.title}</Toast.Title>
				<Show when={opts.description}>
					<Toast.Description class="text-sm opacity-90">
						{opts.description}
					</Toast.Description>
				</Show>
			</div>
			<Toast.CloseButton class="opacity-70 hover:opacity-100" aria-label={m.common_close()}>
				✕
			</Toast.CloseButton>
		</Toast>
	))
}
