import {
	Combobox as BaseCombobox,
	type ComboboxOption,
	type ComboboxProps,
	MultiCombobox as BaseMultiCombobox,
	type MultiComboboxProps,
} from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, type JSX, onMount, Show, splitProps } from 'solid-js'
import { cn } from '~/lib/cn'

export type { ComboboxOption }

const labels = () => ({
	searchLabel: m.common_search(),
	noMatchesLabel: m.common_no_matches(),
	addLabel: m.common_add(),
})

type Extra = {
	/** Red border, like `aria-invalid` inputs. */
	invalid?: boolean
	/** Focus left the whole control (for "touched" validation). */
	onBlur?: () => void
}

/** Calls `onBlur` once focus leaves everything inside the control. */
function FocusScope(props: { onBlur?: () => void; maxLength?: number; children: JSX.Element }) {
	let scope!: HTMLDivElement
	// The base combobox takes no length limit for its (free text) input.
	onMount(() => {
		const input = scope.querySelector('input:not([type="hidden"])')
		if (props.maxLength) input?.setAttribute('maxlength', String(props.maxLength))
	})
	return (
		<div
			ref={scope}
			class="focus-scope"
			onFocusOut={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node | null)) props.onBlur?.()
			}}
		>
			{props.children}
		</div>
	)
}

type Props = Omit<ComboboxProps, 'value'> &
	Extra & {
		/** Controlled value; omit and use `defaultValue` to let the combobox keep it. */
		value?: string
		defaultValue?: string
		/** Submits the value with the enclosing form (as a hidden input). */
		name?: string
		/** Limit of the typed text, for `freeText`. */
		maxLength?: number
	}

/**
 * `Combobox` from solid-components with German texts. Also works uncontrolled
 * (`defaultValue`) and in plain forms (`name`), like the native `<select>` it replaces.
 */
export function Combobox(props: Props) {
	const [local, others] = splitProps(props, [
		'value',
		'defaultValue',
		'name',
		'onChange',
		'invalid',
		'onBlur',
		'class',
		'maxLength',
	])
	const [own, setOwn] = createSignal(local.defaultValue ?? '')
	const value = () => local.value ?? own()
	return (
		<FocusScope onBlur={local.onBlur} maxLength={local.maxLength}>
			<BaseCombobox
				{...labels()}
				{...others}
				class={cn(local.invalid && 'combobox-invalid', local.class)}
				value={value()}
				onChange={(next) => {
					setOwn(next)
					local.onChange?.(next)
				}}
			/>
			<Show when={local.name}>
				<input type="hidden" name={local.name} value={value()} />
			</Show>
		</FocusScope>
	)
}

/** `MultiCombobox` from solid-components with German texts. */
export function MultiCombobox(props: MultiComboboxProps & Extra) {
	const [local, others] = splitProps(props, ['invalid', 'onBlur', 'class'])
	return (
		<FocusScope onBlur={local.onBlur}>
			<BaseMultiCombobox
				{...labels()}
				removeLabel={(label) => m.common_remove_named({ label })}
				{...others}
				class={cn(local.invalid && 'combobox-invalid', local.class)}
			/>
		</FocusScope>
	)
}
