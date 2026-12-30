import { useBlocker } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import {
	createContext,
	createEffect,
	createSignal,
	type JSX,
	onCleanup,
	onMount,
	useContext,
} from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'

type Check = () => boolean
/** What the dialog says when leaving the page, if it isn't about unsaved changes. */
export type LeaveText = { label: string; question: string }
/** For files that are not uploaded yet. */
export const uploadLeaveText = (): LeaveText => ({
	label: m.hm_upload_leave(),
	question: m.hm_upload_leave_question(),
})
type Pending = {
	navigation: boolean
	text?: LeaveText
	finish: (discard: boolean) => void
}
type Checks = Map<Check, (() => LeaveText | undefined) | undefined>
const leaveTextOf = (checks: Checks) => Array.from(checks).find(([check]) => check())?.[1]?.()
const Guard = createContext<{
	checks: Checks
	ask: (pending: Pending) => void
}>()

export function UnsavedChanges(props: { children: JSX.Element }) {
	const checks: Checks = new Map()
	const dirty = () => Array.from(checks.keys()).some((check) => check())
	const [pending, setPending] = createSignal<Pending>()
	function ask(request: Pending) {
		if (pending()) request.finish(false)
		else setPending(request)
	}
	function finish(discard: boolean) {
		const request = pending()
		setPending(undefined)
		request?.finish(discard)
	}
	onCleanup(() => finish(false))
	// Saved or uploaded while the question was open: nothing left to ask about.
	createEffect(() => {
		if (pending()?.navigation && !dirty()) finish(true)
	})
	useBlocker({
		enableBeforeUnload: dirty,
		shouldBlockFn: () =>
			dirty() &&
			new Promise<boolean>((resolve) =>
				ask({
					navigation: true,
					text: leaveTextOf(checks),
					finish: (discard) => resolve(!discard),
				}),
			),
	})
	return (
		<Guard.Provider value={{ checks, ask }}>
			{props.children}
			<ConfirmDialog
				open={!!pending()}
				label={pending()?.text?.label ?? m.common_discard_changes()}
				question={
					pending()?.text?.question ??
					(pending()?.navigation ? m.item_leave_confirm() : m.common_discard_confirm())
				}
				destructive
				onConfirm={() => finish(true)}
				onClose={() => finish(false)}
			/>
		</Guard.Provider>
	)
}

export function useUnsavedChanges(dirty: Check, leaveText?: () => LeaveText | undefined) {
	const guard = useContext(Guard)!
	guard.checks.set(dirty, leaveText)
	onCleanup(() => guard.checks.delete(dirty))
	return (close: () => void) => {
		if (!dirty()) return close()
		guard.ask({
			navigation: false,
			text: leaveText?.(),
			finish: (discard) => {
				if (discard) close()
			},
		})
	}
}

// Read named controls on demand, including hidden combobox values.
export function useFormChanges(extra: Check = () => false) {
	let form: HTMLFormElement | undefined
	let initial: string
	const snapshot = () => JSON.stringify(Array.from(new FormData(form)))
	const reset = () => {
		initial = snapshot()
	}
	const ref = (element: HTMLFormElement) => {
		onMount(() => {
			form = element
			reset()
		})
		onCleanup(() => {
			if (form === element) form = undefined
		})
	}
	const discard = useUnsavedChanges(
		() => !!form?.isConnected && (extra() || snapshot() !== initial),
	)
	return { ref, reset, discard }
}

// A dialog with switchable forms must check its active form before switching or closing.
export function useChangeScope() {
	const { ask } = useContext(Guard)!
	const checks: Checks = new Map()
	const discard = useUnsavedChanges(
		() => Array.from(checks.keys()).some((check) => check()),
		() => leaveTextOf(checks),
	)
	const Scope = (props: { children: JSX.Element }) => (
		<Guard.Provider value={{ checks, ask }}>{props.children}</Guard.Provider>
	)
	return { Scope, discard }
}
