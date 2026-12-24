// A site's visits, newest first. Only shown with the map right.
import { Link } from '@tanstack/solid-router'
import { formatIsoDay } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { sitePhotoUrl } from 'shared/src/sites/constants'
import type { SiteDetail, SiteVisitRow } from 'shared/src/sites/types'
import { createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { rpc } from '~/lib/rpc'
import { useSiteWrite } from './use-site-write'
import { VisitDialog } from './visit-dialog'

export const visitWhen = (v: { visitedOn: string; visitedAt: string | null }) =>
	v.visitedAt
		? m.site_visit_at({ date: formatIsoDay(v.visitedOn), time: v.visitedAt })
		: formatIsoDay(v.visitedOn)

export function SiteVisits(props: { site: SiteDetail; onOpenPhoto: (id: string) => void }) {
	const { write } = useSiteWrite()
	const canEdit = () => props.site.level !== 'view'
	const [dialog, setDialog] = createSignal<{ visit?: SiteVisitRow }>()
	return (
		<section class="page-section" aria-labelledby="site-visits">
			<div class="cluster">
				<h2 id="site-visits" class="push-left section-title">
					{m.site_visits()}
				</h2>
				<Show when={canEdit()}>
					<Button variant="outline" size="sm" onClick={() => setDialog({})}>
						<Icon name="plus" size={16} />
						{m.site_visit_add()}
					</Button>
				</Show>
			</div>
			<Show
				when={props.site.visits.length}
				fallback={<p class="hint">{m.site_visits_empty()}</p>}
			>
				<ul class="stack gap-3">
					<For each={props.site.visits}>
						{(v) => (
							<li class="stack gap-1 list-row">
								<div class="split">
									<span class="medium">{visitWhen(v)}</span>
									<Show when={canEdit()}>
										<span class="row gap-0">
											<Button
												variant="ghost"
												size="icon"
												aria-label={m.site_visit_edit_label({
													date: visitWhen(v),
												})}
												onClick={() => setDialog({ visit: v })}
											>
												<Icon name="pencil" size={16} />
											</Button>
											<ConfirmButton
												label={m.site_visit_delete()}
												ariaLabel={m.site_visit_delete_label({
													date: visitWhen(v),
												})}
												question={m.site_visit_delete_question({
													date: visitWhen(v),
												})}
												confirmLabel={m.site_visit_delete()}
												variant="ghost"
												size="icon"
												destructive
												onConfirm={() =>
													write(
														() => rpc.sites.deleteVisit({ id: v.id }),
														{
															success: m.site_visit_deleted(),
														},
													)
												}
											>
												<Icon name="trash" size={16} />
											</ConfirmButton>
										</span>
									</Show>
								</div>
								<Show when={v.trip}>
									{(t) => (
										<Link
											to="/trips/$tripId"
											params={{ tripId: t().id }}
											class="link small touch-line"
										>
											<Icon name="route" class="icon-inline" size={16} />
											{t().title}
										</Link>
									)}
								</Show>
								<Show when={v.companions}>
									<p class="small muted break">
										{m.site_with({ who: v.companions ?? '' })}
									</p>
								</Show>
								<Show when={v.notes}>
									<p class="small pre-line">{v.notes}</p>
								</Show>
								<Show when={v.photoIds.length}>
									<ul class="thumb-row">
										<For each={v.photoIds}>
											{(id, i) => (
												<li>
													<button
														type="button"
														class="thumb focus-ring"
														aria-label={m.attachments_photo_alt({
															n: i() + 1,
															total: v.photoIds.length,
														})}
														onClick={() => props.onOpenPhoto(id)}
													>
														<img
															src={sitePhotoUrl(id, 'thumb')}
															alt=""
															loading="lazy"
														/>
													</button>
												</li>
											)}
										</For>
									</ul>
								</Show>
							</li>
						)}
					</For>
				</ul>
			</Show>
			<VisitDialog
				open={!!dialog()}
				onClose={() => setDialog(undefined)}
				siteId={props.site.id}
				visit={dialog()?.visit}
			/>
		</section>
	)
}
