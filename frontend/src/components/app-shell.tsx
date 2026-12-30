// App shell for signed-in pages (layout after conex): a top bar whose left
// corner (brand + round collapse knob) is exactly as wide as the sidebar below
// it, a grouped sidebar that collapses to an icon rail (remembered per
// browser), and the page. Phones get a bottom tab bar instead; its "Menü"
// opens the full navigation as a drawer. Entries come from frontend/src/lib/nav.ts,
// for the area (Hausmeister or Spürnase, frontend/src/lib/area.ts) the page is in.
import {
	DropdownMenu,
	NavSidebar,
	type NavSidebarGroup,
	type NavSidebarItem,
	NavSidebarToggle,
} from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { Link, useLocation, useMatch, useNavigate, useRouter } from '@tanstack/solid-router'
import type { SessionUser } from 'backend/src/auth/rpc'
import { m } from 'shared/src/paraglide/messages'
import {
	createEffect,
	createMemo,
	createRenderEffect,
	createSignal,
	createUniqueId,
	For,
	type JSX,
	on,
	onCleanup,
	onMount,
	Show,
} from 'solid-js'
import { AREA_LOGOS, AreaLogo } from '~/components/area-logo'
import { buttonVariants } from '~/components/ui/button'
import { Icon, iconOf } from '~/components/ui/icons'
import { Modal } from '~/components/ui/modal'
import { SearchBar } from '~/components/ui/search-bar'
import { type Area, areaFor, hasSpurnase, markAppRunning, rememberArea } from '~/lib/area'
import { cn } from '~/lib/cn'
import { useQuickSearch } from '~/lib/items/use-quick-search'
import { AREAS, canAdd, isActiveEntry, type NavEntry, navFor, navSearch } from '~/lib/nav'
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

/** Points the SVG icon link of index.html at the area's logo. */
function setTabIcon(area: Area) {
	window.document
		.querySelector('link[rel="icon"][type="image/svg+xml"]')
		?.setAttribute('href', AREA_LOGOS[area])
}

/** The current area's name; opens a menu with both areas, each leading to its start page. */
function AreaSwitcher(props: {
	area: Area
	iconOnly?: boolean
	logoSize?: number
	class?: string
}) {
	const navigate = useNavigate()
	const current = () => AREAS[props.area]
	const label = () => m.area_switch({ area: current().label() })
	return (
		<DropdownMenu
			class={cn(
				buttonVariants({ variant: 'ghost' }),
				'area-switcher',
				props.iconOnly && 'area-switcher-icon',
				props.class,
			)}
			ariaLabel={label()}
			title={label()}
			align="start"
			items={(Object.keys(AREAS) as Area[]).map((area) => ({
				label: AREAS[area].label(),
				icon: (icon: { size?: number }) => <AreaLogo area={area} size={icon.size} />,
				detail: area === props.area ? <Icon name="check" size={18} /> : undefined,
				onSelect: () => void navigate({ to: AREAS[area].home }),
			}))}
		>
			<AreaLogo area={props.area} size={props.logoSize ?? 22} />
			<Show when={!props.iconOnly}>
				<span class="area-switcher-name">{current().label()}</span>
				<Icon name="chevron-down" size={18} class="muted" />
			</Show>
		</DropdownMenu>
	)
}

/** The grouped main navigation (sidebar and drawer). */
function MainNav(props: {
	user: SessionUser
	area: Area
	collapsed?: boolean
	/** The collapsed rail expands over the page while the mouse rests on it. */
	expandOnHover?: boolean
	/** Shows the "+" beside entries that can be added to. */
	quickAdd?: boolean
	class?: string
}) {
	const location = useLocation()
	const navigate = useNavigate()
	const router = useRouter()
	const item = (entry: NavEntry): NavSidebarItem => ({
		href: router.buildLocation({
			to: entry.to as '/',
			search: navSearch(entry, location()) as never,
		}).href,
		label: entry.label(),
		icon: iconOf(entry.icon),
		active: isActiveEntry(location().pathname, entry),
		actions:
			props.quickAdd && entry.add && canAdd(entry, props.user)
				? [{ label: entry.add.label(), icon: iconOf('plus'), href: entry.add.to }]
				: undefined,
	})
	const groups = createMemo((): NavSidebarGroup[] =>
		navFor(props.user, props.area).map((group) => ({
			id: group.id,
			label: group.label?.(),
			items: group.entries.map(item),
		})),
	)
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
				if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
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
 * Top-left corner of the top bar, as wide as the sidebar: the area switcher (the
 * brand for users with one area) and the round toggle sitting on the sidebar's
 * edge line. Collapsed, the switcher shrinks to its icon and the brand goes.
 */
function SidebarCorner(props: { user: SessionUser; area: Area }) {
	return (
		<div class={cn('sidebar-corner', collapsed() && 'sidebar-corner-collapsed')}>
			<Show
				when={hasSpurnase(props.user)}
				fallback={
					<Show when={!collapsed()}>
						<Link to="/" class="brand focus-ring">
							{m.app_name()}
						</Link>
					</Show>
				}
			>
				<AreaSwitcher area={props.area} iconOnly={collapsed()} />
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

/** Search field of the top bar (wide screens): opens the area's results page with `q`. */
function QuickSearch(props: { area: Area }) {
	const spurnase = () => props.area === 'spurnase'
	const { q, setQ, onSubmit } = useQuickSearch(() => (spurnase() ? '/spurnase/search' : '/items'))
	createEffect(
		on(
			() => props.area,
			() => setQ(''),
			{ defer: true },
		),
	)
	return (
		<form class="quick-search" onSubmit={onSubmit}>
			<SearchBar
				class="full-width"
				value={q()}
				onInput={setQ}
				ariaLabel={m.nav_search()}
				placeholder={spurnase() ? m.area_search_spurnase() : m.nav_search_placeholder()}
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

/** The signed-in user; opens the account page, which also holds the sign-out button. */
function AccountLink(props: { user: SessionUser }) {
	return (
		<Link
			to="/account"
			class={cn(buttonVariants({ variant: 'ghost' }), 'account-link')}
			aria-label={`${m.account_nav()}: ${props.user.username}`}
			title={m.account_nav()}
		>
			<Icon name="user-circle" size={22} class="muted" />
			<span class="account-link-name">{props.user.username}</span>
		</Link>
	)
}

function TopBar(props: { user: SessionUser; area: Area }) {
	return (
		<header class="topbar">
			<SidebarCorner user={props.user} area={props.area} />
			{/* Phones: the area switcher, or the brand for users with one area. */}
			<Show
				when={hasSpurnase(props.user)}
				fallback={
					<Link
						to="/"
						activeOptions={{ exact: true }}
						class="brand brand-mobile focus-ring"
					>
						<AreaLogo area={props.area} size={28} />
						{AREAS[props.area].label()}
					</Link>
				}
			>
				<AreaSwitcher area={props.area} logoSize={28} class="area-switcher-mobile" />
			</Show>
			<QuickSearch area={props.area} />
			<div class="topbar-end">
				<InboxLink />
				<AccountLink user={props.user} />
			</div>
		</header>
	)
}

/** Phones: the area's main pages plus "Menü", which opens the drawer. */
function TabBar(props: { area: Area; menuOpen: boolean; onMenu: () => void; menuId: string }) {
	const location = useLocation()

	return (
		<nav class="tabbar" aria-label={m.nav_quick()}>
			<ul>
				<For each={AREAS[props.area].tabs}>
					{(entry) => {
						const active = () => isActiveEntry(location().pathname, entry)
						return (
							<li>
								<Link
									to={entry.to as '/'}
									search={navSearch(entry, location()) as never}
									activeOptions={{ exact: entry.exact }}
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
function MenuDrawer(props: {
	id: string
	user: SessionUser
	area: Area
	open: boolean
	onClose: () => void
}) {
	return (
		<Modal
			id={props.id}
			placement="start"
			class="menu-drawer"
			title={m.nav_menu()}
			open={props.open}
			onClose={props.onClose}
		>
			<MainNav user={props.user} area={props.area} class="drawer-nav" />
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
	const area = createMemo(() => areaFor(props.user, location().pathname))
	createEffect(() => rememberArea(area()))
	onMount(markAppRunning)
	// The area's colours (app.css) are set on <html>: dialogs and menus render outside the shell.
	const root = window.document.documentElement
	createRenderEffect(() => {
		root.dataset.area = area()
	})
	createEffect(() => setTabIcon(area()))
	onCleanup(() => {
		delete root.dataset.area
		setTabIcon('hausmeister')
	})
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
			<TopBar user={props.user} area={area()} />
			<div class="shell-body">
				<MainNav
					user={props.user}
					area={area()}
					collapsed={collapsed()}
					expandOnHover
					quickAdd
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
			<TabBar
				area={area()}
				menuOpen={menuOpen()}
				onMenu={() => setMenuOpen(true)}
				menuId={menuId}
			/>
			<MenuDrawer
				id={menuId}
				user={props.user}
				area={area()}
				open={menuOpen()}
				onClose={() => setMenuOpen(false)}
			/>
		</div>
	)
}
