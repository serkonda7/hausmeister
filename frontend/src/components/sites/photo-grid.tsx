// The thumbnails of a site, by group, each with its caption. Also on the public page.
import { groupPhotos } from 'shared/src/sites/photo-groups'
import { createMemo, For, type JSX, Show } from 'solid-js'

type Photo = { id: string; group?: string | null; caption?: string | null }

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
