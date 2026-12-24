import { useBlocker } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { createContext, createSignal, type JSX, onCleanup, onMount, useContext } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'

type Check = () => boolean
type Pending = { navigation: boolean; finish: (discard: boolean) => void }
const Guard = createContext<{
	checks: Set<Check>
	ask: (pending: Pending) => void
}>()

export function UnsavedChanges(props: { children: JSX.Element }) {
	const checks = new Set<Check>()
	const dirty = () => Array.from(checks).some((check) => check())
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
	useBlocker({
		enableBeforeUnload: dirty,
		shouldBlockFn: () =>
			dirty() &&
			new Promise<boolean>((resolve) =>
				ask({ navigation: true, finish: (discard) => resolve(!discard) }),
			),
	})
	return (
		<Guard.Provider value={{ checks, ask }}>
			{props.children}
			<ConfirmDialog
				open={!!pending()}
				label={m.common_discard_changes()}
				question={
					pending()?.navigation ? m.item_leave_confirm() : m.common_discard_confirm()
				}
				destructive
				onConfirm={() => finish(true)}
				onClose={() => finish(false)}
			/>
		</Guard.Provider>
	)
}

export function useUnsavedChanges(dirty: Check) {
	const guard = useContext(Guard)!
	guard.checks.add(dirty)
	onCleanup(() => guard.checks.delete(dirty))
	return (close: () => void) => {
		if (!dirty()) return close()
		guard.ask({
			navigation: false,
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
	const checks = new Set<Check>()
	const discard = useUnsavedChanges(() => Array.from(checks).some((check) => check()))
	const Scope = (props: { children: JSX.Element }) => (
		<Guard.Provider value={{ checks, ask }}>{props.children}</Guard.Provider>
	)
	return { Scope, discard }
}
