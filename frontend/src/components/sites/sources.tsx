// The numbered sources of an article, edited in place.
import { DropdownMenu } from '@serkonda7/solid-components'
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail, SiteSourceRow } from 'shared/src/sites/types'
import { createMemo, createSignal, For, Show, untrack } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon, iconOf } from '~/components/ui/icons'
import { useChangeScope } from '~/components/unsaved-changes'
import { rpc } from '~/lib/rpc'
import { siteName } from '~/lib/site-name'
import { citeAnchor, jumpTo, sourceAnchor } from './article'
import { SourceForm } from './source-form'
import { useSiteWrite } from './use-site-write'

export function SiteSources(props: {
	site: SiteDetail
	/** The form for a new source is open from the start. */
	startAdding?: boolean
}) {
	const { write } = useSiteWrite()
	const canEdit = () => props.site.level !== 'view'
	/** The source being edited, or 'new'. */
	const [editing, setEditing] = createSignal<string | undefined>(
		untrack(() => (props.startAdding ? 'new' : undefined)),
	)
	const [deleting, setDeleting] = createSignal<SiteSourceRow>()
	const { Scope, discard } = useChangeScope()
	const edit = (id: string | undefined) => discard(() => setEditing(id))
	/** By id: every reload brings new rows, and a new row would lose the form open in it. */
	const sources = createMemo(() => new Map(props.site.sources.map((s) => [s.id, s])))
	const cited = createMemo(() => {
		const numbers = new Set<string>()
		if (!props.site.sources.length) return numbers
		const collect = (text: string) => {
			for (const match of text.matchAll(/\[\^(\d+)\]/g)) numbers.add(match[1]!)
		}
		collect(props.site.article)
		for (const event of props.site.timeline) collect(event.text)
		return numbers
	})

	return (
		<Show when={props.site.sources.length || canEdit()}>
			<section class="page-section" aria-labelledby="site-sources">
				<div class="split">
					<h2 id="site-sources" class="section-title">
						{m.site_sources()}
					</h2>
					<Show when={canEdit() && editing() !== 'new'}>
						<Button
							variant="outline"
							size="sm"
							aria-label={m.site_source_add()}
							onClick={() => edit('new')}
						>
							<Icon name="plus" size={16} />
							{m.common_add()}
						</Button>
					</Show>
				</div>
				<Show when={canEdit() && editing() === 'new'}>
					<Scope>
						<SourceForm
							siteId={props.site.id}
							onClose={() => setEditing(undefined)}
							onCancel={() => edit(undefined)}
						/>
					</Scope>
				</Show>
				<Show when={props.site.sources.length}>
					<ol>
						<For each={Array.from(sources().keys())}>
							{(id) => {
								const s = createMemo<SiteSourceRow>(
									(old) => sources().get(id) ?? old,
									sources().get(id)!,
								)
								return (
									<li id={sourceAnchor(s().number)} tabindex={-1} class="source">
										<span class="source-number">{s().number}.</span>
										<Show
											when={editing() !== s().id}
											fallback={
												<Scope>
													<SourceForm
														siteId={props.site.id}
														source={s()}
														onClose={() => setEditing(undefined)}
														onCancel={() => edit(undefined)}
													/>
												</Scope>
											}
										>
											<div class="source-entry">
												<p class="source-text break">{s().text}</p>
												<div class="source-actions">
													<Show when={cited().has(String(s().number))}>
														<Button
															variant="ghost"
															size="icon"
															aria-label={m.site_source_back_label({
																number: s().number,
															})}
															title={m.site_source_back()}
															onClick={() =>
																jumpTo(citeAnchor(s().number))
															}
														>
															<Icon name="arrow-up" size={16} />
														</Button>
													</Show>
													<Show when={canEdit()}>
														<DropdownMenu
															class={buttonVariants({
																variant: 'ghost',
																size: 'icon',
															})}
															ariaLabel={m.site_source_actions({
																number: s().number,
															})}
															items={[
																{
																	label: m.item_action_edit(),
																	icon: iconOf('pencil'),
																	onSelect: () => edit(s().id),
																},
																{
																	label: m.site_source_delete(),
																	icon: iconOf('trash'),
																	danger: true,
																	onSelect: () =>
																		setDeleting(s()),
																},
															]}
														>
															<Icon name="dots-vertical" size={16} />
														</DropdownMenu>
													</Show>
												</div>
												<Show
													when={
														s().url ||
														s().item ||
														(s().hasDocument && s().entryId)
													}
												>
													<div class="source-links">
														<Show when={s().hasDocument && s().entryId}>
															{(entryId) => (
																<Link
																	to="/bibliography/$entryId"
																	params={{
																		entryId: entryId(),
																	}}
																	class="link small touch-line"
																>
																	<Icon name="book" size={16} />
																	{m.bib_doc_read()}
																</Link>
															)}
														</Show>
														<Show when={s().item}>
															{(item) => (
																<Link
																	to="/items/$itemId"
																	params={{
																		itemId: item().id,
																	}}
																	class="link small touch-line"
																	title={item().name}
																	aria-label={m.bib_item({
																		name: item().name,
																	})}
																>
																	<Icon name="box" size={16} />
																	{m.bib_field_item()}
																</Link>
															)}
														</Show>
														<Show when={s().url}>
															{(url) => (
																<a
																	href={url()}
																	class="link small break-all touch-line"
																	title={url()}
																	target="_blank"
																	rel="noopener noreferrer"
																>
																	<Icon
																		name="external-link"
																		size={16}
																	/>
																	{siteName(url())}
																</a>
															)}
														</Show>
													</div>
												</Show>
											</div>
										</Show>
									</li>
								)
							}}
						</For>
					</ol>
				</Show>
				<ConfirmDialog
					label={m.site_source_delete()}
					question={m.site_source_delete_question({ number: deleting()?.number ?? '' })}
					destructive
					open={!!deleting()}
					onClose={() => setDeleting(undefined)}
					onConfirm={() => {
						const { id } = deleting()!
						return write(() => rpc.sites.deleteSource({ id }))
					}}
				/>
			</section>
		</Show>
	)
}
