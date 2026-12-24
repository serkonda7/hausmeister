// Inventory items that belong to a site. The server only sends the visible ones.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail } from 'shared/src/sites/types'
import { createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { ItemPicker, searchVisibleItems } from '~/components/item-types/pickers'
import { TypeIcon } from '~/components/item-types/type-icon'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { rpc } from '~/lib/rpc'
import { useSiteWrite } from './use-site-write'

export function SiteLinkedItems(props: { site: SiteDetail }) {
	const { write } = useSiteWrite()
	const canEdit = () => props.site.level !== 'view'
	const [adding, setAdding] = createSignal(false)

	async function link(itemId: string) {
		const ok = await write(() => rpc.sites.linkItem({ siteId: props.site.id, itemId }), {
			success: m.site_item_added(),
		})
		if (ok) setAdding(false)
	}

	return (
		<Show when={props.site.items.length || canEdit()}>
			<section class="page-section" aria-labelledby="site-items">
				<h2 id="site-items" class="section-title">
					{m.site_items()}
				</h2>
				<Show when={props.site.items.length}>
					<ul class="stack gap-1">
						<For each={props.site.items}>
							{(item) => (
								<li class="row">
									<Link
										to="/items/$itemId"
										params={{ itemId: item.id }}
										class="linked-row grow focus-ring"
									>
										<TypeIcon name={item.typeIcon} size={18} />
										<span class="stack gap-0 grow">
											<span class="break">{item.name}</span>
											<span class="fine-print">{item.typeName}</span>
										</span>
									</Link>
									<Show when={canEdit()}>
										<ConfirmButton
											label={m.site_item_remove()}
											ariaLabel={m.site_item_remove_label({
												name: item.name,
											})}
											question={m.site_item_remove_question({
												name: item.name,
											})}
											confirmLabel={m.site_item_remove()}
											variant="ghost"
											size="icon"
											onConfirm={() =>
												write(() =>
													rpc.sites.unlinkItem({
														siteId: props.site.id,
														itemId: item.id,
													}),
												)
											}
										>
											<Icon name="x" size={16} />
										</ConfirmButton>
									</Show>
								</li>
							)}
						</For>
					</ul>
				</Show>
				<Show when={canEdit()}>
					<Show
						when={adding()}
						fallback={
							<Button
								variant="outline"
								class="self-start"
								onClick={() => setAdding(true)}
							>
								<Icon name="plus" size={16} />
								{m.site_item_add()}
							</Button>
						}
					>
						<div class="stack">
							<label for="site-item" class="label-text">
								{m.field_kind_item()}
							</label>
							<ItemPicker
								id="site-item"
								label={m.field_kind_item()}
								value={undefined}
								search={searchVisibleItems}
								onChange={(v) => typeof v === 'string' && void link(v)}
							/>
							<Button
								variant="ghost"
								class="self-start"
								onClick={() => setAdding(false)}
							>
								{m.common_cancel()}
							</Button>
						</div>
					</Show>
				</Show>
			</section>
		</Show>
	)
}
