// The numbered sources of an article, edited in place. Editors see which [^n] cites each.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail, SiteSourceRow } from 'shared/src/sites/types'
import { createMemo, createSignal, For, Show, untrack } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { useChangeScope } from '~/components/unsaved-changes'
import { copyText } from '~/lib/copy-text'
import { rpc } from '~/lib/rpc'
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
	const { Scope, discard } = useChangeScope()
	const edit = (id: string | undefined) => discard(() => setEditing(id))
	/** By id: every reload brings new rows, and a new row would lose the form open in it. */
	const ids = createMemo(() => props.site.sources.map((s) => s.id))
	const cited = (n: number) =>
		[props.site.article, ...props.site.timeline.map((e) => e.text)].some((text) =>
			text.includes(`[^${n}]`),
		)

	function copy(n: number) {
		const marker = `[^${n}]`
		return copyText(marker, {
			copied: m.site_source_copied({ marker }),
			failed: m.site_source_copy_failed({ marker }),
		})
	}

	return (
		<Show when={props.site.sources.length || canEdit()}>
			<section class="page-section" aria-labelledby="site-sources">
				<h2 id="site-sources" class="section-title">
					{m.site_sources()}
				</h2>
				<Show when={canEdit() && props.site.sources.length}>
					<p class="hint">{m.site_sources_hint()}</p>
				</Show>
				<Show when={props.site.sources.length}>
					<ol class="sources">
						<For each={ids()}>
							{(id) => {
								const s = createMemo<SiteSourceRow>(
									(old) => props.site.sources.find((x) => x.id === id) ?? old,
									props.site.sources.find((x) => x.id === id)!,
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
												<div class="stack gap-1">
													<p class="break">{s().text}</p>
													<Show when={s().url}>
														{(url) => (
															<a
																href={url()}
																class="link small break-all touch-line"
																target="_blank"
																rel="noopener noreferrer"
															>
																{url()}
															</a>
														)}
													</Show>
													<Show when={s().item}>
														{(item) => (
															<Link
																to="/items/$itemId"
																params={{ itemId: item().id }}
																class="link small touch-line"
															>
																{m.bib_item({ name: item().name })}
															</Link>
														)}
													</Show>
													<Show when={s().hasDocument && s().entryId}>
														{(entryId) => (
															<Link
																to="/bibliography/$entryId"
																params={{ entryId: entryId() }}
																class="link small touch-line"
															>
																{m.bib_doc_read()}
															</Link>
														)}
													</Show>
												</div>
												<div class="cluster gap-1">
													<Show when={cited(s().number)}>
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
														<Button
															variant="outline"
															size="sm"
															class="mono"
															aria-label={m.site_source_copy_label({
																marker: `[^${s().number}]`,
															})}
															onClick={() => void copy(s().number)}
														>
															<Icon name="copy" size={16} />
															{`[^${s().number}]`}
														</Button>
														<Button
															variant="ghost"
															size="icon"
															aria-label={m.site_source_edit_label({
																number: s().number,
															})}
															onClick={() => edit(s().id)}
														>
															<Icon name="pencil" size={16} />
														</Button>
														<ConfirmButton
															label={m.site_source_delete()}
															ariaLabel={m.site_source_delete_label({
																number: s().number,
															})}
															question={m.site_source_delete_question(
																{
																	number: s().number,
																},
															)}
															confirmLabel={m.site_source_delete()}
															variant="ghost"
															size="icon"
															destructive
															onConfirm={() =>
																write(() =>
																	rpc.sites.deleteSource({
																		id: s().id,
																	}),
																)
															}
														>
															<Icon name="trash" size={16} />
														</ConfirmButton>
													</Show>
												</div>
											</div>
										</Show>
									</li>
								)
							}}
						</For>
					</ol>
				</Show>
				<Show when={canEdit()}>
					<Show
						when={editing() === 'new'}
						fallback={
							<Button
								variant="outline"
								class="self-start"
								onClick={() => edit('new')}
							>
								<Icon name="plus" size={16} />
								{m.site_source_add()}
							</Button>
						}
					>
						<Scope>
							<SourceForm
								siteId={props.site.id}
								onClose={() => setEditing(undefined)}
								onCancel={() => edit(undefined)}
							/>
						</Scope>
					</Show>
				</Show>
			</section>
		</Show>
	)
}
