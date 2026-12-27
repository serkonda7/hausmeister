// App shell for signed-in pages (layout after conex): a top bar whose left
// corner (brand + round collapse knob) is exactly as wide as the sidebar below
// it, a grouped sidebar that collapses to an icon rail (remembered per
// browser), and the page. Phones get a bottom tab bar instead; its "Menü"
// opens the full navigation as a drawer. Entries come from frontend/src/lib/nav.ts.
import {
	NavSidebar,
	type NavSidebarGroup,
	type NavSidebarItem,
	NavSidebarToggle,
} from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { Link, useLocation, useMatch, useNavigate } from '@tanstack/solid-router'
import type { SessionUser } from 'backend/src/auth/rpc'
import { m } from 'shared/src/paraglide/messages'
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
import { useQuickSearch } from '~/lib/items/use-quick-search'
import { canAdd, isActivePath, NAV_HOME, type NavEntry, navFor, TAB_BAR } from '~/lib/nav'
import { unreadNotificationsQuery } from '~/lib/notification-queries'
import { steadyData } from '~/lib/steady-data'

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

/** The grouped main navigation (sidebar and drawer), with quick-add actions. */
function MainNav(props: {
	user: SessionUser
	collapsed?: boolean
	/** The collapsed rail expands over the page while the mouse rests on it. */
	expandOnHover?: boolean
	class?: string
}) {
	const location = useLocation()
	const navigate = useNavigate()
	const item = (entry: NavEntry): NavSidebarItem => ({
		href: entry.to,
		label: entry.label(),
		icon: iconOf(entry.icon),
		active: isActivePath(location().pathname, entry.to),
		actions:
			entry.add && canAdd(entry, props.user)
				? [{ label: entry.add.label(), icon: iconOf('plus'), href: entry.add.to }]
				: undefined,
	})
	const groups = createMemo((): NavSidebarGroup[] => [
		{ id: 'home', items: [item(NAV_HOME)] },
		...navFor(props.user).map((group) => ({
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
			expandOnHover={props.expandOnHover}
			storageKey={FOLDED_KEY}
			class={props.class}
			onNavigate={(event, href) => {
				// Modified clicks keep the browser's behaviour (new tab, window).
				if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return
				event.preventDefault()
				void navigate({ href })
			}}
			footer={
				<span title={m.nav_version({ version: __APP_VERSION__ })}>{__APP_VERSION__}</span>
			}
		/>
	)
}

/**
 * Top-left corner of the top bar, as wide as the sidebar: the brand and the
 * round toggle sitting on the sidebar's edge line. Collapsed, only the toggle remains.
 */
function SidebarCorner() {
	return (
		<div class={cn('sidebar-corner', collapsed() && 'sidebar-corner-collapsed')}>
			<Show when={!collapsed()}>
				<Link to="/" class="brand focus-ring">
					{m.app_name()}
				</Link>
			</Show>
			<NavSidebarToggle
				class="sidebar-corner-toggle"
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
	const { q, setQ, onSubmit } = useQuickSearch()
	return (
		<form class="quick-search" onSubmit={onSubmit}>
			<SearchBar
				class="full-width"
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
	// A refetch must not suspend the shell: an open dialog on the page would stop being modal.
	const counts = steadyData(q)
	const unread = () => counts()?.unread ?? 0
	return (
		<Link
			to="/notifications"
			class="inbox-link focus-ring"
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
				<span aria-hidden="true" class="inbox-count" data-testid="inbox-count">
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
				variant="ghost"
				class="user-menu-trigger"
				title={props.user.username}
			>
				<Icon name="user-circle" size={22} class="muted" />
				<span class="user-menu-name">{props.user.username}</span>
				<span class="user-menu-sr">{props.user.username}</span>
			</DropdownMenuTrigger>
			<DropdownMenuContent class="user-menu">
				<DropdownMenuLabel>@{props.user.username}</DropdownMenuLabel>
				<DropdownMenuSeparator />
				<DropdownMenuItem onSelect={() => navigate({ to: '/account' })}>
					<Icon name="user" size={18} class="muted" />
					{m.account_nav()}
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={logout}>
					<Icon name="logout" size={18} class="muted" />
					{m.nav_logout()}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	)
}

function TopBar(props: { user: SessionUser }) {
	return (
		<header class="topbar">
			<SidebarCorner />
			<Link to="/" class="brand brand-mobile focus-ring">
				{m.app_name()}
			</Link>
			<QuickSearch />
			<div class="topbar-end">
				<InboxLink />
				<UserMenu user={props.user} />
			</div>
		</header>
	)
}

/** Phones: the most used pages plus "Menü", which opens the drawer. */
function TabBar(props: { menuOpen: boolean; onMenu: () => void; menuId: string }) {
	const location = useLocation()

	return (
		<nav class="tabbar" aria-label={m.nav_quick()}>
			<ul>
				<For each={TAB_BAR}>
					{(entry) => {
						const active = () => isActivePath(location().pathname, entry.to)
						return (
							<li>
								<Link
									to={entry.to as '/'}
									class="tabbar-cell"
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
						class="tabbar-cell"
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
			<MainNav user={props.user} class="drawer-nav" />
		</Modal>
	)
}

export function AppShell(props: { user: SessionUser; children: JSX.Element }) {
	const location = useLocation()
	const newType = useMatch({ from: '/_authed/admin/types/new', shouldThrow: false })
	const editType = useMatch({ from: '/_authed/admin/types/$typeId', shouldThrow: false })
	const bibliography = useMatch({ from: '/_authed/bibliography/', shouldThrow: false })
	const document = useMatch({ from: '/_authed/bibliography/$entryId', shouldThrow: false })
	// The map uses all the room beside the sidebar and does not scroll the page.
	const map = useMatch({ from: '/_authed/map/', shouldThrow: false })
	const menuId = createUniqueId()
	const [menuOpen, setMenuOpen] = createSignal(false)
	// A tap on an entry navigates; the drawer then gets out of the way.
	createEffect(
		on(
			() => location().href,
			() => setMenuOpen(false),
			{ defer: true },
		),
	)

	return (
		<div class="shell">
			<a href="#main" class="skip-link">
				{m.nav_skip()}
			</a>
			<TopBar user={props.user} />
			<div class="shell-body">
				<MainNav
					user={props.user}
					collapsed={collapsed()}
					expandOnHover
					class="shell-sidebar"
				/>
				<main
					id="main"
					class="shell-main"
					classList={{
						'shell-main-wide':
							!!newType() || !!editType() || !!bibliography() || !!document(),
						'shell-main-full': !!map(),
					}}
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
