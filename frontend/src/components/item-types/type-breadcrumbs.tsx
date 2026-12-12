import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'

export function TypeBreadcrumbs(props: { current: string }) {
	return (
		<nav aria-label={m.item_breadcrumbs()}>
			<ol class="cluster gap-1 small">
				<li>
					<Link to="/admin/types" class="link">
						{m.types_title()}
					</Link>
				</li>
				<li class="row gap-1 breadcrumb">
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
