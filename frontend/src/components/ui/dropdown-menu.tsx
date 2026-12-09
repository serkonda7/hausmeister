import {
	type ComponentProps,
	createContext,
	createSignal,
	createUniqueId,
	type JSX,
	splitProps,
	useContext,
} from 'solid-js'
import { Button } from '~/components/ui/button'
import { cn } from '~/lib/cn'

type MenuCtx = {
	id: string
	open: () => boolean
	setOpen: (open: boolean) => void
	trigger: () => HTMLButtonElement | undefined
	setTrigger: (el: HTMLButtonElement) => void
	close: () => void
}

const Ctx = createContext<MenuCtx>()

function useMenu() {
	const ctx = useContext(Ctx)
	if (!ctx) throw new Error('DropdownMenu parts must be inside <DropdownMenu>')
	return ctx
}

/** Menu on the native popover API: light dismiss, Escape and focus return come from the browser. */
export function DropdownMenu(props: { children: JSX.Element }) {
	const id = createUniqueId()
	const [open, setOpen] = createSignal(false)
	const [trigger, setTrigger] = createSignal<HTMLButtonElement>()
	const close = () => document.getElementById(id)?.hidePopover()
	return (
		<Ctx.Provider value={{ id, open, setOpen, trigger, setTrigger, close }}>
			{props.children}
		</Ctx.Provider>
	)
}

export function DropdownMenuTrigger(props: ComponentProps<typeof Button>) {
	const menu = useMenu()
	return (
		<Button
			ref={menu.setTrigger}
			popovertarget={menu.id}
			aria-haspopup="menu"
			aria-expanded={menu.open()}
			aria-controls={menu.id}
			{...props}
		/>
	)
}

const GAP = 4
const EDGE = 8

function items(menu: HTMLElement) {
	return [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')]
}

function onMenuKeyDown(e: KeyboardEvent & { currentTarget: HTMLElement }) {
	const list = items(e.currentTarget)
	if (!list.length) return
	const i = list.indexOf(document.activeElement as HTMLElement)
	let next: number | undefined
	if (e.key === 'ArrowDown') next = (i + 1) % list.length
	else if (e.key === 'ArrowUp') next = (i - 1 + list.length) % list.length
	else if (e.key === 'Home') next = 0
	else if (e.key === 'End') next = list.length - 1
	else if (e.key === 'Tab') e.currentTarget.hidePopover()
	if (next === undefined) return
	e.preventDefault()
	list[next]?.focus()
}

export function DropdownMenuContent(props: ComponentProps<'div'>) {
	const menu = useMenu()
	const [local, others] = splitProps(props, ['class'])

	function place(el: HTMLElement) {
		const t = menu.trigger()?.getBoundingClientRect()
		if (!t) return
		const w = el.offsetWidth
		const h = el.offsetHeight
		// Align to the trigger's right edge; flip above when there is no room below.
		const left = Math.max(EDGE, Math.min(t.right - w, window.innerWidth - w - EDGE))
		const below = t.bottom + GAP
		const top = below + h > window.innerHeight - EDGE ? Math.max(EDGE, t.top - GAP - h) : below
		el.style.left = `${left}px`
		el.style.top = `${top}px`
	}

	return (
		<div
			id={menu.id}
			popover="auto"
			role="menu"
			tabindex={-1}
			class={cn('menu', local.class)}
			onToggle={(e) => {
				const el = e.currentTarget
				const isOpen = (e as ToggleEvent).newState === 'open'
				menu.setOpen(isOpen)
				if (!isOpen) return
				place(el)
				;(items(el)[0] ?? el).focus()
			}}
			onKeyDown={onMenuKeyDown}
			{...others}
		/>
	)
}

type ItemProps = Omit<ComponentProps<'button'>, 'onSelect'> & { onSelect?: () => void }

export function DropdownMenuItem(props: ItemProps) {
	const menu = useMenu()
	const [local, others] = splitProps(props, ['class', 'onSelect'])
	return (
		<button
			type="button"
			role="menuitem"
			tabindex={-1}
			class={cn('menu-item', local.class)}
			onClick={() => {
				menu.close()
				local.onSelect?.()
			}}
			{...others}
		/>
	)
}

export function DropdownMenuLabel(props: ComponentProps<'div'>) {
	const [local, others] = splitProps(props, ['class'])
	return <div class={cn('menu-label', local.class)} {...others} />
}

export function DropdownMenuSeparator(props: ComponentProps<'hr'>) {
	const [local, others] = splitProps(props, ['class'])
	return <hr class={cn('menu-separator', local.class)} {...others} />
}
