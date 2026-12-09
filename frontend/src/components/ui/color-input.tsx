import { ColorInput as BaseColorInput, type ColorInputProps } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'

/** `ColorInput` from solid-components with German texts. */
export function ColorInput(props: ColorInputProps) {
	return <BaseColorInput pickerLabel={m.common_pick_color()} {...props} />
}
