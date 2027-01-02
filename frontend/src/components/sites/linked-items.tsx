// Inventory items that belong to a site. The server only sends the visible ones.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail } from 'shared/src/sites/types'
import { createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { ItemPicker, searchVisibleItems } from '~/components/item-types/pickers'
import { TypeIcon } from '~/components/item-types/type-icon'
import { Button } from '~/components/ui/button'
import { FormRow } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { rpc } from '~/lib/rpc'
import { useSiteWrite } from './use-site-write'

export function SiteLinkedItems(props: { site: SiteDetail }) {
	const { write } = useSiteWrite()
	const canEdit = () => props.site.level !== 'view'
	const [adding, setAdding] = createSignal(false)

	let toggle: HTMLButtonElement | undefined

	function startAdding() {
		setAdding(true)
		document.getElementById('site-item')?.focus()
	}
	async function link(itemId: string) {
		const ok = await write(() => rpc.sites.linkItem({ siteId: props.site.id, itemId }), {
			success: m.site_item_added(),
		})
		if (!ok) return
		setAdding(false)
		toggle?.focus()
	}

	return (
		<Show when={props.site.items.length || canEdit()}>
			<section class="page-section" aria-labelledby="site-items">
				<div class="split">
					<h2 id="site-items" class="section-title">
						{m.site_items()}
					</h2>
					<Show when={canEdit()}>
						{/* One button for both, so that it keeps the focus. */}
						<Button
							ref={toggle}
							variant={adding() ? 'ghost' : 'outline'}
							size="sm"
							aria-label={adding() ? undefined : m.site_item_add()}
							onClick={() => (adding() ? setAdding(false) : startAdding())}
						>
							<Show when={!adding()} fallback={m.common_cancel()}>
								<Icon name="plus" size={16} />
								{m.site_item_add_short()}
							</Show>
						</Button>
					</Show>
				</div>
				<Show when={adding()}>
					<div class="inline-fields">
						<FormRow id="site-item" label={m.field_kind_item()}>
							{(a) => (
								<ItemPicker
									id={a.id}
									value={undefined}
									search={searchVisibleItems}
									onChange={(v) => typeof v === 'string' && void link(v)}
								/>
							)}
						</FormRow>
					</div>
				</Show>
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
			</section>
		</Show>
	)
}
