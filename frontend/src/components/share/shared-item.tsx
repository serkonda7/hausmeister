// An item as anyone with its public link sees it.
import { m } from 'shared/src/paraglide/messages'
import type { SharedItem } from 'shared/src/shares/types'
import { For, Show } from 'solid-js'
import { PageHeader } from '~/components/ui/page-header'
import { SharedPhotos } from './shared-photos'

export function SharedItemView(props: { token: string; item: SharedItem }) {
	const i = () => props.item
	return (
		<article class="stack gap-4">
			<PageHeader title={i().name} description={i().typeName} />
			<SharedPhotos
				token={props.token}
				name={i().name}
				photos={i().photoIds.map((id) => ({ id }))}
			/>
			<Show when={i().description}>
				<p class="pre-line break">{i().description}</p>
			</Show>
			<Show when={i().details}>
				{(d) => (
					<Show when={d().condition || d().fields.length}>
						<section class="page-section" aria-labelledby="shared-details">
							<h2 id="shared-details" class="section-title">
								{m.item_details()}
							</h2>
							<dl class="facts">
								<Show when={d().condition}>
									<dt class="hint">{m.item_field_condition()}</dt>
									<dd class="break">{d().condition}</dd>
								</Show>
								<For each={d().fields}>
									{(f) => (
										<>
											<dt class="hint">{f.label}</dt>
											<dd class="pre-line break">
												<Show when={f.href} fallback={f.text}>
													{(href) => (
														<a
															class="link-underlined"
															href={href()}
															rel="noopener noreferrer"
															target="_blank"
														>
															{f.text}
														</a>
													)}
												</Show>
											</dd>
										</>
									)}
								</For>
							</dl>
						</section>
					</Show>
				)}
			</Show>
		</article>
	)
}
