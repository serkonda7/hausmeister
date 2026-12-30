// The icon of an item type: a button showing it, which opens a few common icons, a field
// for any Tabler id and the upload of an own icon.
import { useQueryClient } from '@tanstack/solid-query'
import {
	isBuiltinTypeIcon,
	isTypeIcon,
	MAX_TYPE_ICON_BYTES,
	TYPE_ICON_ACCEPT,
	type TypeIcon as TypeIconName,
	uploadedTypeIconKind,
} from 'shared/src/item-types/icons'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import { uploadTypeIcon } from '~/components/attachments/upload-client'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { createPopover } from '~/components/ui/popover'
import { itemTypeErrorMessage } from '~/lib/item-types/errors'
import { typeIconQuery } from '~/lib/item-types/queries'
import { runAction } from '~/lib/run-action'
import { TypeIcon } from './type-icon'

/** The common ones, one row. Other bundled icons are chosen by their Tabler id. */
const CHOICES: { name: TypeIconName; label: () => string }[] = [
	{ name: 'box', label: m.types_icon_box },
	{ name: 'book', label: m.types_icon_book },
	{ name: 'tool', label: m.types_icon_tool },
	{ name: 'device-laptop', label: m.types_icon_device_laptop },
	{ name: 'shirt', label: m.types_icon_shirt },
	{ name: 'tools-kitchen-2', label: m.types_icon_tools_kitchen_2 },
	{ name: 'car', label: m.types_icon_car },
]

/** The id to show in the Tabler field: neither one of the choices nor uploaded. */
const tablerId = (name: string | null) =>
	name && !CHOICES.some((c) => c.name === name) && !uploadedTypeIconKind(name) ? name : ''

export function IconPicker(props: {
	value: string | null
	disabled?: boolean
	onChange: (name: string) => void
}) {
	const queryClient = useQueryClient()
	const [typed, setTyped] = createSignal('')
	const [busy, setBusy] = createSignal<'load' | 'upload' | null>(null)
	const [error, setError] = createSignal<{ of: 'load' | 'upload'; text: string } | null>(null)
	const popover = createPopover((panel) => {
		if (!busy()) {
			setTyped(tablerId(props.value))
			setError(null)
		}
		;(panel.querySelector<HTMLElement>('[aria-pressed=true]') ?? panel).focus()
	})
	let fileInput!: HTMLInputElement

	// Only the latest choice counts: a slow answer must not replace a newer one.
	let latest = 0
	let timer: ReturnType<typeof setTimeout> | undefined
	const cancel = () => {
		latest++
		clearTimeout(timer)
		setBusy(null)
		setError(null)
	}
	onCleanup(cancel)

	function choose(name: string) {
		cancel()
		props.onChange(name)
		popover.close()
	}

	/** Takes a typed id over once the server has its icon. */
	async function load(name: string, close: boolean) {
		cancel()
		if (!name) return
		const run = latest
		const failed = (text: string) => setError({ of: 'load', text })
		if (!isTypeIcon(name) || uploadedTypeIconKind(name)) return failed(m.types_error_icon())
		if (!isBuiltinTypeIcon(name) && name !== props.value) {
			setBusy('load')
			const loaded = await runAction(() => queryClient.fetchQuery(typeIconQuery(name)), {
				onError: (err) => {
					if (run === latest) failed(itemTypeErrorMessage(err))
					return true
				},
			})
			if (run !== latest) return
			setBusy(null)
			if (!loaded) return
		}
		props.onChange(name)
		if (close) popover.close()
	}

	async function upload(file: File) {
		cancel()
		const run = latest
		setBusy('upload')
		const icon = await runAction(
			async () => {
				const r = await uploadTypeIcon(file)
				if (!r.ok) throw r.error
				return r.value
			},
			{
				onError: (err) => {
					if (run === latest) setError({ of: 'upload', text: itemTypeErrorMessage(err) })
					return true
				},
			},
		)
		if (run !== latest) return
		setBusy(null)
		if (icon) choose(icon)
	}

	const errorOf = (of: 'load' | 'upload') => {
		const e = error()
		return e?.of === of ? e.text : undefined
	}

	return (
		<>
			<Button
				variant="outline"
				class="icon-picker-trigger"
				disabled={props.disabled}
				aria-label={m.types_icon_change()}
				title={m.types_icon_change()}
				{...popover.trigger}
			>
				<TypeIcon name={props.value} size={22} />
				<Icon name="chevron-down" size={14} class="muted" />
			</Button>
			<div
				{...popover.panel}
				aria-label={m.types_icon_picker()}
				class="popover-panel icon-picker"
			>
				<Show when={popover.open()}>
					<div class="icon-picker-grid">
						<For each={CHOICES}>
							{(choice) => (
								<Button
									size="icon"
									variant="ghost"
									aria-pressed={(props.value ?? 'box') === choice.name}
									aria-label={choice.label()}
									title={choice.label()}
									onClick={() => choose(choice.name)}
								>
									<Icon name={choice.name} />
								</Button>
							)}
						</For>
					</div>
					<div class="inline-fields">
						<div class="stack gap-1">
							<Label for="type-icon" class="label-text">
								{m.types_icon()}
							</Label>
							<Input
								id="type-icon"
								value={typed()}
								placeholder={m.types_icon_example()}
								spellcheck={false}
								autocapitalize="none"
								autocomplete="off"
								aria-invalid={!!errorOf('load') || undefined}
								aria-describedby="type-icon-status"
								onInput={(e) => {
									const name = e.currentTarget.value.trim().toLowerCase()
									setTyped(e.currentTarget.value)
									cancel()
									timer = setTimeout(() => void load(name, false), 350)
								}}
								onKeyDown={(e) => {
									if (e.key !== 'Enter') return
									// Not the type's form.
									e.preventDefault()
									void load(typed().trim().toLowerCase(), true)
								}}
							/>
							<div id="type-icon-status" role="status">
								<Show
									when={errorOf('load')}
									fallback={
										<Show when={busy() === 'load'}>
											<p class="fine-print">{m.types_icon_loading()}</p>
										</Show>
									}
								>
									{(text) => <p class="error-text medium">{text()}</p>}
								</Show>
							</div>
							<a
								class="fine-print link"
								href="https://tabler.io/icons"
								target="_blank"
								rel="noopener noreferrer"
							>
								{m.types_icon_catalogue()}
							</a>
						</div>
					</div>
					<div class="stack gap-1 icon-picker-upload">
						<Button
							variant="outline"
							disabled={busy() === 'upload'}
							aria-describedby="type-icon-upload-hint"
							onClick={() => fileInput.click()}
						>
							<Show
								when={uploadedTypeIconKind(props.value ?? '')}
								fallback={<Icon name="upload" size={16} />}
							>
								<TypeIcon name={props.value} />
							</Show>
							{busy() === 'upload' ? m.types_icon_uploading() : m.types_icon_upload()}
						</Button>
						<Show when={errorOf('upload')}>
							{(text) => (
								<p class="error-text medium" role="alert">
									{text()}
								</p>
							)}
						</Show>
						<p id="type-icon-upload-hint" class="fine-print">
							{m.types_icon_upload_hint({ max: MAX_TYPE_ICON_BYTES / 1_000_000 })}
						</p>
					</div>
				</Show>
				<input
					ref={fileInput}
					type="file"
					accept={TYPE_ICON_ACCEPT}
					class="sr-only"
					tabIndex={-1}
					aria-hidden="true"
					onChange={(e) => {
						const file = e.currentTarget.files?.[0]
						e.currentTarget.value = ''
						if (file) void upload(file)
					}}
				/>
			</div>
		</>
	)
}
