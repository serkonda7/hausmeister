/** Joins class names, skipping falsy ones: `cn('btn', active && 'btn-active', props.class)`. */
export function cn(...inputs: (string | false | null | undefined)[]) {
	return inputs.filter(Boolean).join(' ')
}
