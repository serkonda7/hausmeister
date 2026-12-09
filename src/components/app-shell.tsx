// App shell for signed-in pages (layout after conex): a top bar whose left
// corner (brand + round collapse knob) is exactly as wide as the sidebar below
// it, a grouped sidebar that collapses to an icon rail (remembered per
// browser), and the page. Phones get a bottom tab bar instead; its "Menü"
// opens the full navigation as a drawer. Entries come from src/lib/nav.ts.
import {
	NavSidebar,
	type NavSidebarGroup,
	type NavSidebarItem,
	NavSidebarToggle,
} from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { Link, useLocation, useNavigate } from '@tanstack/solid-router'
import {
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	type JSX,
	on,
	Show,
} from 'solid-js'
import { Button } from '~/components/ui/button'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { Icon, iconOf } from '~/components/ui/icons'
import { Modal } from '~/components/ui/modal'
import { SearchBar } from '~/components/ui/search-bar'
import { cn } from '~/lib/cn'
import { roleLabel } from '~/lib/labels'
import { canAdd, isActivePath, NAV_HOME, type NavEntry, navFor, TAB_BAR } from '~/lib/nav'
import { unreadNotificationsQuery } from '~/lib/notification-queries'
import { m } from '~/paraglide/messages'
import type { SessionUser } from '~/server/auth/functions'

export async function logout() {
	// Loaded on demand: the auth client (with WebAuthn) is large and only needed here.
	const { authClient } = await import('~/lib/auth-client')
	await authClient.signOut()
	window.location.assign('/login')
}

const COLLAPSED_KEY = 'hausmeister:sidebar-collapsed'
const FOLDED_KEY = 'hausmeister:nav-folded'

function readCollapsed(): boolean {
	try {
		return typeof window !== 'undefined' && window.localStorage.getItem(COLLAPSED_KEY) === '1'
	} catch {
		return false
	}
}

// One per browser tab; the shell is rendered in the browser only (SPA).
const [collapsed, setCollapsedSignal] = createSignal(readCollapsed())

function setCollapsed(next: boolean) {
	setCollapsedSignal(next)
	try {
		window.localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0')
	} catch {
		// Storage blocked: the choice lasts until the page reloads.
	}
}

const focusRing =
	'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1'

/** The grouped main navigation (sidebar and drawer), with quick-add actions. */
function MainNav(props: { user: SessionUser; collapsed?: boolean; class?: string }) {
	const location = useLocation()
	const navigate = useNavigate()
	const item = (entry: NavEntry): NavSidebarItem => ({
		href: entry.to,
		label: entry.label(),
		icon: iconOf(entry.icon),
		active: isActivePath(location().pathname, entry.to),
		actions:
			entry.add && canAdd(entry, props.user.role)
				? [{ label: entry.add.label(), icon: iconOf('plus'), href: entry.add.to }]
				: undefined,
	})
	const groups = createMemo((): NavSidebarGroup[] => [
		{ id: 'home', items: [item(NAV_HOME)] },
		...navFor(props.user.role).map((group) => ({
			id: group.id,
			label: group.label(),
			items: group.entries.map(item),
		})),
	])
	return (
		<NavSidebar
			ariaLabel={m.nav_main()}
			groups={groups()}
			collapsed={props.collapsed}
			storageKey={FOLDED_KEY}
			class={props.class}
			onNavigate={(event, href) => {
				// Modified clicks keep the browser's behaviour (new tab, window).
				if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return
				event.preventDefault()
				void navigate({ to: href as '/' })
			}}
		/>
	)
}

/**
 * Top-left corner of the top bar, as wide as the sidebar: the brand and the
 * round toggle sitting on the sidebar's edge line. Collapsed, only the toggle remains.
 */
function SidebarCorner() {
	return (
		<div
			class={cn(
				'relative hidden shrink-0 items-center self-stretch border-r pl-4 pr-6 md:flex',
				collapsed() ? 'w-(--sidebar-rail-width)' : 'w-(--sidebar-width)',
			)}
		>
			<Show when={!collapsed()}>
				<Link to="/" class={cn('truncate rounded-sm text-lg font-bold', focusRing)}>
					{m.app_name()}
				</Link>
			</Show>
			<NavSidebarToggle
				class="absolute -right-3 top-1/2 z-10 -translate-y-1/2"
				collapsed={collapsed()}
				onCollapsedChange={setCollapsed}
				expandLabel={m.nav_expand()}
				collapseLabel={m.nav_collapse()}
			/>
		</div>
	)
}

/** Search field of the top bar (wide screens): opens the item list with `q`. */
function QuickSearch() {
	const navigate = useNavigate()
	const [q, setQ] = createSignal('')
	return (
		<form
			class="hidden min-w-0 max-w-sm flex-1 md:flex"
			onSubmit={(e) => {
				e.preventDefault()
				const text = q().trim()
				void navigate({ to: '/items', search: (text ? { q: text } : {}) as never })
			}}
		>
			<SearchBar
				class="w-full"
				value={q()}
				onInput={setQ}
				ariaLabel={m.nav_search()}
				placeholder={m.nav_search_placeholder()}
				shortcutKey="k"
			/>
		</form>
	)
}

/** The inbox with its unread count (polled every two minutes and on focus). */
function InboxLink() {
	const q = useQuery(() => unreadNotificationsQuery())
	const unread = () => q.data?.unread ?? 0
	return (
		<Link
			to="/notifications"
			class={cn(
				'relative inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground md:size-9',
				focusRing,
			)}
			activeProps={{ class: 'text-foreground' }}
			aria-label={
				unread()
					? m.notifications_link_unread({ count: unread() })
					: m.notifications_title()
			}
			title={m.notifications_title()}
			data-testid="inbox-link"
		>
			<Icon name="bell" />
			<Show when={unread() > 0}>
				<span
					aria-hidden="true"
					class="absolute right-0.5 top-0.5 min-w-5 rounded-full bg-destructive px-1 text-center text-xs font-semibold leading-5 text-destructive-foreground md:-right-1 md:-top-1"
					data-testid="inbox-count"
				>
					{unread() > 99 ? '99+' : unread()}
				</span>
			</Show>
		</Link>
	)
}

function UserMenu(props: { user: SessionUser }) {
	const navigate = useNavigate()
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				as={Button}
				variant="ghost"
				class="h-11 gap-2 px-2 md:h-10"
				title={props.user.displayName}
			>
				<Icon name="user-circle" size={22} class="text-muted-foreground" />
				<span class="hidden min-w-0 flex-col items-start text-left leading-tight md:flex">
					<span class="max-w-40 truncate">{props.user.displayName}</span>
					<span class="text-xs font-normal text-muted-foreground">
						{roleLabel(props.user.role)}
					</span>
				</span>
				<span class="sr-only md:hidden">{props.user.displayName}</span>
			</DropdownMenuTrigger>
			<DropdownMenuContent class="min-w-48">
				<DropdownMenuLabel>@{props.user.username}</DropdownMenuLabel>
				<DropdownMenuSeparator />
				<DropdownMenuItem onSelect={() => navigate({ to: '/account' })}>
					<Icon name="user" size={18} class="text-muted-foreground" />
					{m.account_nav()}
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={logout}>
					<Icon name="logout" size={18} class="text-muted-foreground" />
					{m.nav_logout()}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	)
}

function TopBar(props: { user: SessionUser }) {
	return (
		<header class="sticky top-0 z-40 flex h-(--topbar-height) items-center gap-3 border-b bg-card pr-2 pl-4 md:gap-4 md:pl-0 md:pr-3 print:hidden">
			<SidebarCorner />
			<Link to="/" class={cn('truncate rounded-sm text-lg font-bold md:hidden', focusRing)}>
				{m.app_name()}
			</Link>
			<QuickSearch />
			<div class="ml-auto flex shrink-0 items-center gap-1 md:gap-2">
				<InboxLink />
				<UserMenu user={props.user} />
			</div>
		</header>
	)
}

/** Phones: the most used pages plus "Menü", which opens the drawer. */
function TabBar(props: { menuOpen: boolean; onMenu: () => void; menuId: string }) {
	const location = useLocation()
	const cell =
		'flex h-16 w-full flex-col items-center justify-center gap-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
	return (
		<nav
			class="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
			aria-label={m.nav_quick()}
		>
			<ul class="grid grid-cols-5">
				<For each={TAB_BAR}>
					{(entry) => {
						const active = () => isActivePath(location().pathname, entry.to)
						return (
							<li>
								<Link
									to={entry.to as '/'}
									class={cn(
										cell,
										active()
											? 'font-semibold text-primary'
											: 'text-muted-foreground',
									)}
									aria-current={active() ? 'page' : undefined}
								>
									<Icon name={entry.icon} size={22} />
									{entry.label()}
								</Link>
							</li>
						)
					}}
				</For>
				<li>
					<button
						type="button"
						class={cn(cell, props.menuOpen ? 'text-primary' : 'text-muted-foreground')}
						aria-haspopup="dialog"
						aria-expanded={props.menuOpen}
						aria-controls={props.menuOpen ? props.menuId : undefined}
						onClick={() => props.onMenu()}
					>
						<Icon name="menu" size={22} />
						{m.nav_menu()}
					</button>
				</li>
			</ul>
		</nav>
	)
}

/** Phones: the full navigation as a drawer from the left. */
function MenuDrawer(props: { id: string; user: SessionUser; open: boolean; onClose: () => void }) {
	return (
		<Modal
			id={props.id}
			placement="start"
			class="menu-drawer"
			title={m.nav_menu()}
			open={props.open}
			onClose={props.onClose}
		>
			<MainNav user={props.user} class="w-full border-0 p-0" />
		</Modal>
	)
}

export function AppShell(props: { user: SessionUser; children: JSX.Element }) {
	const location = useLocation()
	const menuId = createUniqueId()
	const [menuOpen, setMenuOpen] = createSignal(false)
	// A tap on an entry navigates; the drawer then gets out of the way.
	createEffect(
		on(
			() => location().pathname,
			() => setMenuOpen(false),
			{ defer: true },
		),
	)

	return (
		<div class="flex min-h-dvh flex-col">
			<a
				href="#main"
				class="sr-only z-50 rounded-md bg-popover px-3 py-2 focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
			>
				{m.nav_skip()}
			</a>
			<TopBar user={props.user} />
			<div class="flex flex-1">
				<MainNav
					user={props.user}
					collapsed={collapsed()}
					class="sticky top-(--topbar-height) hidden h-[calc(100dvh-var(--topbar-height))] md:flex print:hidden"
				/>
				<main
					id="main"
					class="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8 print:max-w-none print:p-0"
				>
					{props.children}
				</main>
			</div>
			<TabBar menuOpen={menuOpen()} onMenu={() => setMenuOpen(true)} menuId={menuId} />
			<MenuDrawer
				id={menuId}
				user={props.user}
				open={menuOpen()}
				onClose={() => setMenuOpen(false)}
			/>
		</div>
	)
}
