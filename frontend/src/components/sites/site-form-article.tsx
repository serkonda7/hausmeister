// The article: Markdown with a preview.
import { SegmentedControl } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { SITE_ARTICLE_MAX } from 'shared/src/sites/constants'
import { createSignal, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Textarea } from '~/components/ui/textarea'
import { Article } from './article'

export function SiteArticleField(props: {
	value: string
	onInput: (v: string) => void
	sources?: readonly { number: number }[]
	disabled?: boolean
}) {
	const [preview, setPreview] = createSignal(false)
	let textarea!: HTMLTextAreaElement

	// The headings the import prompt asks for too, each with an empty bullet.
	const insertOutline = () => {
		const first = `## ${m.siteform_outline_building()}\n\n- `
		props.onInput(`${first}\n\n## ${m.siteform_outline_history()}\n\n- `)
		textarea.focus()
		textarea.setSelectionRange(first.length, first.length)
	}

	return (
		<div class="stack">
			<label for="site-article" class="label-text">
				{m.siteform_article()}
			</label>
			<SegmentedControl
				class="self-start"
				ariaLabel={m.siteform_article_mode()}
				options={[
					{ value: 'write', label: m.siteform_write() },
					{ value: 'preview', label: m.siteform_preview() },
				]}
				value={preview() ? 'preview' : 'write'}
				onChange={(v) => setPreview(v === 'preview')}
			/>
			<div class="siteform-article">
				<Show
					when={preview()}
					fallback={
						<>
							<Textarea
								ref={textarea}
								id="site-article"
								rows={10}
								maxLength={SITE_ARTICLE_MAX}
								aria-describedby="site-article-hint"
								disabled={props.disabled}
								value={props.value}
								onInput={(e) => props.onInput(e.currentTarget.value)}
							/>
							<Show when={!props.disabled && !props.value.trim()}>
								<Button
									variant="secondary"
									size="sm"
									class="self-start"
									onClick={insertOutline}
								>
									{m.siteform_outline()}
								</Button>
							</Show>
						</>
					}
				>
					<div class="siteform-preview">
						<Show
							when={props.value.trim()}
							fallback={<p class="muted">{m.site_article_empty()}</p>}
						>
							<Article markdown={props.value} sources={props.sources} />
						</Show>
					</div>
				</Show>
				<p id="site-article-hint" class="hint">
					{m.siteform_article_hint()}
				</p>
			</div>
		</div>
	)
}
