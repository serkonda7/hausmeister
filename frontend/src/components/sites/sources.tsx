// The numbered sources of an article, edited in place. Editors see which [^n] cites each.
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail, SiteSourceRow } from 'shared/src/sites/types'
import { createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { FormRow } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { showToast } from '~/components/ui/toast'
import { useChangeScope, useFormChanges } from '~/components/unsaved-changes'
import { rpc } from '~/lib/rpc'
import { citeAnchor, jumpTo, sourceAnchor } from './article'
import { field } from './form-dialog'
import { useSiteWrite } from './use-site-write'

export function SiteSources(props: { site: SiteDetail }) {
	const { write } = useSiteWrite()
	const canEdit = () => props.site.level !== 'view'
	/** The source being edited, or 'new'. */
	const [editing, setEditing] = createSignal<string>()
	const { Scope, discard } = useChangeScope()
	const edit = (id: string | undefined) => discard(() => setEditing(id))
	const cited = (n: number) =>
		[props.site.article, ...props.site.timeline.map((e) => e.text)].some((text) =>
			text.includes(`[^${n}]`),
		)

	async function copy(n: number) {
		const marker = `[^${n}]`
		try {
			await navigator.clipboard.writeText(marker)
			showToast({ title: m.site_source_copied({ marker }), variant: 'success' })
		} catch {
			// No clipboard without HTTPS: the marker is on the button to type off.
			showToast({ title: m.site_source_copy_failed({ marker }), variant: 'error' })
		}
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
						<For each={props.site.sources}>
							{(s) => (
								<li id={sourceAnchor(s.number)} tabindex={-1} class="source">
									<span class="source-number">{s.number}.</span>
									<Show
										when={editing() !== s.id}
										fallback={
											<Scope>
												<SourceForm
													siteId={props.site.id}
													source={s}
													onClose={() => setEditing(undefined)}
													onCancel={() => edit(undefined)}
												/>
											</Scope>
										}
									>
										<div class="stack gap-1">
											<p class="break">{s.text}</p>
											<Show when={s.url}>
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
											<div class="cluster gap-1">
												<Show when={cited(s.number)}>
													<Button
														variant="ghost"
														size="icon"
														aria-label={m.site_source_back_label({
															number: s.number,
														})}
														title={m.site_source_back()}
														onClick={() => jumpTo(citeAnchor(s.number))}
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
															marker: `[^${s.number}]`,
														})}
														onClick={() => void copy(s.number)}
													>
														<Icon name="copy" size={16} />
														{`[^${s.number}]`}
													</Button>
													<Button
														variant="ghost"
														size="icon"
														aria-label={m.site_source_edit_label({
															number: s.number,
														})}
														onClick={() => edit(s.id)}
													>
														<Icon name="pencil" size={16} />
													</Button>
													<ConfirmButton
														label={m.site_source_delete()}
														ariaLabel={m.site_source_delete_label({
															number: s.number,
														})}
														question={m.site_source_delete_question({
															number: s.number,
														})}
														confirmLabel={m.site_source_delete()}
														variant="ghost"
														size="icon"
														destructive
														onConfirm={() =>
															write(() =>
																rpc.sites.deleteSource({
																	id: s.id,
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
							)}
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

function SourceForm(props: {
	siteId: string
	source?: SiteSourceRow
	onClose: () => void
	onCancel: () => void
}) {
	const { write, busy } = useSiteWrite()
	const changes = useFormChanges()
	const id = () => `source-${props.source?.id ?? 'new'}`

	async function submit(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault()
		const data = new FormData(e.currentTarget)
		const values = { text: field(data, 'text'), url: field(data, 'url') || null }
		if (!values.text) return
		const ok = await write<unknown>(() =>
			props.source
				? rpc.sites.updateSource({ id: props.source.id, ...values })
				: rpc.sites.addSource({ siteId: props.siteId, ...values }),
		)
		if (ok) props.onClose()
	}

	return (
		<form ref={changes.ref} class="stack gap-2 inline-fields full-width" onSubmit={submit}>
			<FormRow id={`${id()}-text`} label={m.site_source_text()} required>
				{(a) => (
					<Input
						{...a}
						name="text"
						maxLength={500}
						autofocus
						value={props.source?.text ?? ''}
					/>
				)}
			</FormRow>
			<FormRow id={`${id()}-url`} label={m.site_source_url()}>
				{(a) => (
					<Input
						{...a}
						type="url"
						name="url"
						pattern="https?://.*"
						placeholder="https://"
						maxLength={1000}
						value={props.source?.url ?? ''}
					/>
				)}
			</FormRow>
			<div class="cluster">
				<Button type="submit" disabled={busy()}>
					{m.common_save()}
				</Button>
				<Button variant="outline" onClick={props.onCancel}>
					{m.common_cancel()}
				</Button>
			</div>
		</form>
	)
}
