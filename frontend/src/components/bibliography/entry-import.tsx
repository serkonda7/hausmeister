// Fills the fields of an entry from an AI's answer about its PDF. Sits inside the
// entry's form, so its own controls have no name and nothing here submits.
import { m } from 'shared/src/paraglide/messages'
import { createSignal, Show } from 'solid-js'
import { CopyPrompt } from '~/components/ai-import/copy-prompt'
import { Button } from '~/components/ui/button'
import { FormRow } from '~/components/ui/form-row'
import { Textarea } from '~/components/ui/textarea'
import { showToast } from '~/components/ui/toast'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { type EntryDetails, entryPrompt, parseEntryDetails } from './entry-prompt'

export function EntryImport(props: {
	/** Prefix of the element ids. */
	id: string
	onFill: (details: EntryDetails) => void
}) {
	const [open, setOpen] = createSignal(false)
	const [text, setText] = createSignal('')
	const [error, setError] = createSignal<string>()
	const inputId = () => `${props.id}-ai-json`
	useUnsavedChanges(() => !!text().trim())

	function fill() {
		const result = parseEntryDetails(text())
		if ('error' in result) {
			setError(result.error)
			document.getElementById(inputId())?.focus()
			return
		}
		props.onFill(result.details)
		setText('')
		setOpen(false)
		showToast({ title: m.bib_ai_filled(), variant: 'success' })
		document.getElementById(`${props.id}-title`)?.focus()
	}

	return (
		<details
			class="siteform-more entry-import"
			open={open()}
			onToggle={(e) => setOpen(e.currentTarget.open)}
		>
			<summary class="focus-ring">{m.bib_ai()}</summary>
			<div class="stack">
				<div class="cluster">
					<p class="hint">{m.bib_ai_intro()}</p>
					<CopyPrompt prompt={entryPrompt} />
				</div>
				<FormRow id={inputId()} label={m.bib_ai_answer()} error={error()}>
					{(a) => (
						<>
							<Textarea
								{...a}
								class="entry-import-text mono"
								spellcheck={false}
								value={text()}
								onInput={(e) => {
									setText(e.currentTarget.value)
									setError(undefined)
								}}
							/>
							<Show when={text().trim()}>
								<Button variant="outline" class="self-start" onClick={fill}>
									{m.bib_ai_fill()}
								</Button>
							</Show>
						</>
					)}
				</FormRow>
			</div>
		</details>
	)
}
