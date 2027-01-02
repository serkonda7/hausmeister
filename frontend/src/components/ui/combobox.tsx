import {
	Combobox as BaseCombobox,
	type ComboboxOption,
	type ComboboxProps,
	MultiCombobox as BaseMultiCombobox,
	type MultiComboboxProps,
} from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, type JSX, onMount, splitProps } from 'solid-js'

export type { ComboboxOption }

const labels = () => ({
	searchLabel: m.common_search(),
	noMatchesLabel: m.common_no_matches(),
	addLabel: m.common_add(),
	loadingLabel: m.common_loading(),
})

type Extra = {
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
		'onChange',
		'onBlur',
		'maxLength',
	])
	const [own, setOwn] = createSignal(local.defaultValue ?? '')
	const value = () => local.value ?? own()
	return (
		<FocusScope onBlur={local.onBlur} maxLength={local.maxLength}>
			<BaseCombobox
				{...labels()}
				{...others}
				value={value()}
				onChange={(next) => {
					setOwn(next)
					local.onChange?.(next)
				}}
			/>
		</FocusScope>
	)
}

/** `MultiCombobox` from solid-components with German texts. */
export function MultiCombobox(props: MultiComboboxProps & Extra) {
	const [local, others] = splitProps(props, ['onBlur'])
	return (
		<FocusScope onBlur={local.onBlur}>
			<BaseMultiCombobox
				{...labels()}
				removeLabel={(label) => m.common_remove_named({ label })}
				{...others}
			/>
		</FocusScope>
	)
}
