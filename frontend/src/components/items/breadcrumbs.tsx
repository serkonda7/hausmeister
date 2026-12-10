// An item's place as breadcrumbs: locations, then containers. A container the
// caller cannot see shows as one neutral placeholder step (Crumb "hidden").
import { Link } from '@tanstack/solid-router'
import type { Crumb } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { For, Match, Show, Switch } from 'solid-js'
import { Icon } from '~/components/ui/icons'

export function ItemBreadcrumbs(props: { path: Crumb[]; label?: string; empty?: string }) {
	return (
		<Show
			when={props.path.length}
			fallback={<span class="muted">{props.empty ?? m.item_no_location()}</span>}
		>
			<nav aria-label={props.label ?? m.item_breadcrumbs()}>
				<ol class="cluster gap-1">
					<For each={props.path}>
						{(c, i) => (
							<li class="row gap-1 breadcrumb">
								<Show when={i() > 0}>
									<span aria-hidden="true" class="muted">
										›
									</span>
								</Show>
								<Switch>
									<Match when={c.kind === 'location' && c}>
										{(l) => (
											<Link
												to="/locations/$locationId"
												params={{ locationId: l().id }}
												class="break link"
											>
												{l().name}
											</Link>
										)}
									</Match>
									<Match when={c.kind === 'item' && c}>
										{(it) => (
											<Link
												to="/items/$itemId"
												params={{ itemId: it().id }}
												class="break link"
											>
												<Icon name="package" class="icon-inline" />
												{it().name}
											</Link>
										)}
									</Match>
									<Match when={c.kind === 'hidden'}>
										<span class="muted italic">
											{m.items_hidden_container()}
										</span>
									</Match>
								</Switch>
							</li>
						)}
					</For>
				</ol>
			</nav>
		</Show>
	)
}
