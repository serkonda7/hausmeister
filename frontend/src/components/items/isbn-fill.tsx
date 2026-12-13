// ISBN auto-fill in quick add: type or scan the ISBN, fetch the book data (rpc.isbn.lookup) and hand name and attribute values to the form.
// Shown for types whose ISBN field has lookup sources.
// The ISBN is checksum-validated before anything is sent.
import { Link } from '@tanstack/solid-router'
import { toIsbn13 } from 'shared/src/isbn'
import { type BookLookupResult, SOURCE_LABEL } from 'shared/src/isbn-types'
import { isValidIsbn, normalizeIsbn } from 'shared/src/item-types/fields'
import { m } from 'shared/src/paraglide/messages'
import { createEffect, createSignal, Show } from 'solid-js'
import { CameraScanner, useScanSupport } from '~/components/scan/camera-scanner'
import { Button } from '~/components/ui/button'
import { iconOf } from '~/components/ui/icons'
import { rpc } from '~/lib/rpc'
import { actionErrorText } from '~/lib/run-action'

const Search = iconOf('search')
const Camera = iconOf('camera')
const Close = iconOf('x')

export type FoundBook = Extract<BookLookupResult, { status: 'found' }>

export function IsbnFill(props: {
	typeId: string
	/** Prefilled ISBN (scan without a match); looked up right away. */
	initial?: string
	onFound: (r: FoundBook) => void
	/** Every checked ISBN (ISBN-13), found or not, so the form's ISBN field gets it too. */
	onIsbn?: (isbn13: string) => void
	disabled?: boolean
}) {
	const support = useScanSupport('ean_13')
	const [isbn, setIsbn] = createSignal(props.initial ?? '')
	const [status, setStatus] = createSignal<{ text: string; error?: boolean }>()
	const [busy, setBusy] = createSignal(false)
	const [scanning, setScanning] = createSignal(false)

	async function run(value = isbn()) {
		const v = normalizeIsbn(value)
		if (!isValidIsbn(v)) {
			setStatus({ text: m.isbn_invalid(), error: true })
			return
		}
		const isbn13 = toIsbn13(v)
		if (isbn13) props.onIsbn?.(isbn13)
		setBusy(true)
		setStatus({ text: m.isbn_looking_up() })
		try {
			const r = await rpc.isbn.lookup({ isbn: v, typeId: props.typeId })
			if (r.status === 'found') {
				props.onFound(r)
				setStatus({
					text: m.isbn_found({
						source: SOURCE_LABEL[r.book.source],
						title: [r.book.title, r.book.authors.join(', ')]
							.filter(Boolean)
							.join(' – '),
					}),
				})
			} else
				setStatus({
					text: r.status === 'not_found' ? m.isbn_not_found() : m.isbn_unavailable(),
					error: true,
				})
		} catch (err) {
			setStatus({ text: actionErrorText(err), error: true })
		} finally {
			setBusy(false)
		}
	}

	let started = false
	createEffect(() => {
		if (started || !props.initial || !props.typeId) return
		started = true
		void run(props.initial)
	})

	return (
		<section class="soft-box" aria-labelledby="isbn-fill-h">
			<h2 id="isbn-fill-h" class="label-text">
				{m.isbn_fill_title()}
			</h2>
			<div class="cluster isbn-controls">
				<label for="isbn-fill" class="sr-only">
					{m.isbn_label()}
				</label>
				<input
					id="isbn-fill"
					class="input mono"
					inputmode="numeric"
					autocomplete="off"
					placeholder={m.isbn_placeholder()}
					value={isbn()}
					disabled={props.disabled || scanning()}
					onInput={(e) => setIsbn(e.currentTarget.value)}
					onKeyDown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault()
							void run()
						}
					}}
					aria-describedby="isbn-fill-status"
				/>
				<Button
					type="button"
					variant="secondary"
					disabled={busy() || props.disabled || scanning()}
					onClick={() => void run()}
				>
					<Search size={18} />
					{m.isbn_fetch()}
				</Button>
				<Show when={support() === 'yes'}>
					<Button
						type="button"
						variant="outline"
						disabled={busy() || props.disabled}
						aria-expanded={scanning()}
						onClick={() => {
							setStatus(undefined)
							setScanning((active) => !active)
						}}
					>
						<Show when={scanning()} fallback={<Camera size={18} />}>
							<Close size={18} />
						</Show>
						{scanning() ? m.isbn_stop() : m.isbn_scan()}
					</Button>
				</Show>
			</div>
			<Show when={scanning()}>
				<CameraScanner
					embedded
					paused={false}
					onError={(text) => {
						setScanning(false)
						setStatus({ text, error: true })
					}}
					onCode={(raw) => {
						const v = normalizeIsbn(raw)
						if (!isValidIsbn(v)) return
						setIsbn(v)
						setScanning(false)
						void run(v)
					}}
				/>
			</Show>
			<p
				hidden={!status()}
				id="isbn-fill-status"
				role="status"
				class={status()?.error ? 'error-text' : 'hint'}
			>
				{status()?.text}
			</p>
			<p class="small">
				<Link to="/items/shelf" search={{ type: props.typeId }} class="link">
					{m.shelf_link_many()}
				</Link>
			</p>
		</section>
	)
}
