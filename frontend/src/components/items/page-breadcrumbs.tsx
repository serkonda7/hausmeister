import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'
import { BreadcrumbItem, Breadcrumbs } from '~/components/ui/breadcrumbs'
import { cn } from '~/lib/cn'

export function ItemPageBreadcrumbs(props: {
	current: string
	item?: { id: string; name: string }
}) {
	return (
		<Breadcrumbs class={cn('small', !props.item && 'wide-only')}>
			<BreadcrumbItem first>
				<Link to="/items" class="link">
					{m.nav_items()}
				</Link>
			</BreadcrumbItem>
			<Show when={props.item}>
				{(item) => (
					<BreadcrumbItem>
						<Link to="/items/$itemId" params={{ itemId: item().id }} class="break link">
							{item().name}
						</Link>
					</BreadcrumbItem>
				)}
			</Show>
			<BreadcrumbItem current class="wide-only">
				{props.current}
			</BreadcrumbItem>
		</Breadcrumbs>
	)
}
