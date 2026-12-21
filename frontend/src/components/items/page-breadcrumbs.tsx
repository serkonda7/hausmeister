import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'

export function ItemPageBreadcrumbs(props: {
	current: string
	item?: { id: string; name: string }
}) {
	return (
		<nav aria-label={m.item_breadcrumbs()} classList={{ 'wide-only': !props.item }}>
			<ol class="cluster gap-1 small">
				<li>
					<Link to="/items" class="link">
						{m.nav_items()}
					</Link>
				</li>
				<Show when={props.item}>
					{(item) => (
						<li class="row gap-1 breadcrumb">
							<span aria-hidden="true" class="muted">
								›
							</span>
							<Link
								to="/items/$itemId"
								params={{ itemId: item().id }}
								class="break link"
							>
								{item().name}
							</Link>
						</li>
					)}
				</Show>
				<li class="row gap-1 breadcrumb wide-only">
					<span aria-hidden="true" class="muted">
						›
					</span>
					<span aria-current="page" class="break">
						{props.current}
					</span>
				</li>
			</ol>
		</nav>
	)
}
