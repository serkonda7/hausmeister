// The thumbnails of a site, by group, each with its caption. Also on the public page.
import { m } from 'shared/src/paraglide/messages'
import { groupPhotos } from 'shared/src/sites/photo-groups'
import { createMemo, createSignal, For, type JSX, Show } from 'solid-js'
import { Button } from '~/components/ui/button'

type Photo = {
	id: string
	group?: string | null
	caption?: string | null
	compare?: string | null
}

export function PhotoGrid<T extends Photo>(props: {
	photos: T[]
	/** The tile of one photo. */
	children: (photo: T) => JSX.Element
}) {
	const groups = createMemo(() => groupPhotos(props.photos))
	// By name, so that a reload keeps the tiles (and the focus on them).
	const names = () => groups().map((g) => g.group)
	return (
		<For each={names()}>
			{(name) => (
				<div class="stack gap-2">
					<Show when={name}>
						<h2 class="section-title break">{name}</h2>
					</Show>
					<ul class="photo-grid">
						<For each={groups().find((g) => g.group === name)?.photos}>
							{(p) => (
								<li>
									{props.children(p)}
									<Show when={p.caption}>
										<p class="fine-print break">{p.caption}</p>
									</Show>
								</li>
							)}
						</For>
					</ul>
				</div>
			)}
		</For>
	)
}

const STRIP_MAX = 4

/** A few of the photos that are not shown large above it; a button shows all in their groups. */
export function PhotoStrip<T extends Photo>(props: {
	photos: T[]
	/** Then and now are shown large, else the first photo. */
	paired: boolean
	/** The tile of one photo. */
	children: (photo: T) => JSX.Element
	/** More buttons beside "all photos". */
	actions?: JSX.Element
}) {
	const [all, setAll] = createSignal(false)
	const rest = createMemo(() =>
		props.photos.filter((p, i) => (props.paired ? !p.compare : i > 0)),
	)
	const hasMore = () =>
		props.photos.length > 1 &&
		(props.paired || rest().length > STRIP_MAX || props.photos.some((p) => p.group))
	return (
		<>
			<Show
				when={all() && hasMore()}
				fallback={
					<Show when={rest().length}>
						<ul class="photo-grid photo-strip">
							<For each={rest().slice(0, STRIP_MAX)}>
								{(p) => (
									<li>
										{props.children(p)}
										<Show when={p.caption}>
											<p
												class="fine-print truncate"
												title={p.caption ?? undefined}
											>
												{p.caption}
											</p>
										</Show>
									</li>
								)}
							</For>
						</ul>
					</Show>
				}
			>
				<PhotoGrid photos={props.photos}>{props.children}</PhotoGrid>
			</Show>
			<div class="cluster photo-strip-actions">
				<Show when={hasMore()}>
					<Button variant="outline" aria-expanded={all()} onClick={() => setAll(!all())}>
						{all()
							? m.site_photos_less()
							: m.site_photos_all({ count: props.photos.length })}
					</Button>
				</Show>
				{props.actions}
			</div>
		</>
	)
}
