// On the item page: the places on the map this item is linked to. Hidden when none.
import { useQuery } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { For, Show } from 'solid-js'
import { Icon } from '~/components/ui/icons'
import { SITE_CATEGORY_ICONS, siteCategoryLabel } from '~/lib/sites/labels'
import { itemSitesQuery } from '~/lib/sites/queries'
import { steadyData } from '~/lib/steady-data'

export function ItemSites(props: { itemId: string }) {
	const q = useQuery(() => itemSitesQuery(props.itemId))
	const sites = steadyData(q)
	return (
		<Show when={sites()?.length}>
			<section class="page-section" aria-labelledby="item-sites">
				<h2 id="item-sites" class="section-title">
					{m.site_item_places()}
				</h2>
				<ul class="stack gap-1">
					<For each={sites()}>
						{(s) => (
							<li>
								<Link
									to="/sites/$siteId"
									params={{ siteId: s.id }}
									class="linked-row focus-ring"
								>
									<Icon name={SITE_CATEGORY_ICONS[s.category]} size={18} />
									<span class="stack gap-0 grow">
										<span class="break">{s.name}</span>
										<span class="fine-print">
											{siteCategoryLabel(s.category)}
										</span>
									</span>
								</Link>
							</li>
						)}
					</For>
				</ul>
			</section>
		</Show>
	)
}
