// The two fields of a research with an AI: the prompt to copy, and its answer. Goes into an .inline-fields form.
import { m } from 'shared/src/paraglide/messages'
import { FormRow } from '~/components/ui/form-row'
import { Textarea } from '~/components/ui/textarea'
import { CopyPrompt } from './copy-prompt'

export const AI_ANSWER_ID = 'siteimport-json'

export function AiAnswerFields(props: {
	prompt: () => string
	/** Under the prompt. */
	hint: string
	value: string
	error?: string
	disabled?: boolean
	onInput: (value: string) => void
}) {
	return (
		<>
			<div class="stack">
				<span class="label-text label">{m.siteimport_prompt_label()}</span>
				<CopyPrompt prompt={props.prompt} />
				<p class="hint">{props.hint}</p>
			</div>
			<FormRow id={AI_ANSWER_ID} label={m.siteimport_json()} error={props.error}>
				{(a) => (
					<Textarea
						{...a}
						class="siteimport-text mono"
						rows={4}
						spellcheck={false}
						placeholder={m.siteimport_json_placeholder()}
						value={props.value}
						disabled={props.disabled}
						onInput={(e) => props.onInput(e.currentTarget.value)}
					/>
				)}
			</FormRow>
		</>
	)
}
