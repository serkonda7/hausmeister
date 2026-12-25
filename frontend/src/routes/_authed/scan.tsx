import { createFileRoute, Link } from '@tanstack/solid-router'
import { isValidIsbn, normalizeIsbn } from 'shared/src/item-types/fields'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import type { CodeLookup } from 'shared/src/scan/types'
import { createSignal, Show } from 'solid-js'
import { CameraScanner, useScanSupport } from '~/components/scan/camera-scanner'
import { ScanResult } from '~/components/scan/scan-result'
import { Button } from '~/components/ui/button'
import { iconOf } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { rpc } from '~/lib/rpc'
import { actionErrorText, runAction } from '~/lib/run-action'

export const Route = createFileRoute('/_authed/scan')({
	head: () => ({ meta: [{ title: `${m.scan_title()} · ${m.app_name()}` }] }),
	component: ScanPage,
})

const Scan = iconOf('scan')
const Camera = iconOf('camera')
const Search = iconOf('search')
const Book = iconOf('book')
const Package = iconOf('package')

/** Digits (and X) that look like an ISBN attempt: 10 or 13 characters, starting 97 if 13. */
const looksLikeIsbn = (s: string) => /^(97[89]\d{10}|\d{9}[\dX])$/.test(s)

function ScanPage() {
	const ctx = Route.useRouteContext()
	const support = useScanSupport()
	const [scanning, setScanning] = createSignal(true)
	const [cameraError, setCameraError] = createSignal<string>()
	const [code, setCode] = createSignal('')
	const [error, setError] = createSignal<string>()
	const [result, setResult] = createSignal<CodeLookup>()
	const [busy, setBusy] = createSignal(false)
	const canAdd = () => can(ctx().user, 'items.write')
	const canPlace = () => can(ctx().user, 'items.read')

	async function lookup(raw: string) {
		const value = raw.trim()
		if (!value || busy() || result()) return
		setBusy(true)
		setError(undefined)
		const hit = await runAction(() => rpc.scan.lookup({ code: value }), {
			onError: (err) => {
				setError(actionErrorText(err))
				return true
			},
		})
		setBusy(false)
		setResult(hit)
	}

	function onTyped(e: SubmitEvent) {
		e.preventDefault()
		const v = code().trim()
		if (!v) return
		const isbn = normalizeIsbn(v)
		if (looksLikeIsbn(isbn) && !isValidIsbn(isbn)) {
			setResult(undefined)
			setError(m.scan_isbn_invalid())
			return
		}
		void lookup(v)
	}

	return (
		<div class="scan-page stack gap-4">
			<PageHeader title={m.scan_title()} />
			<Show when={result()}>
				{(r) => (
					<>
						<ScanResult result={r()} canAdd={canAdd()} />
						<Button
							size="lg"
							onClick={() => {
								setCode('')
								setCameraError(undefined)
								setResult(undefined)
							}}
						>
							<Scan /> {m.scan_next()}
						</Button>
					</>
				)}
			</Show>
			<Show when={!result()}>
				<Show when={support() === 'yes'}>
					<Show
						when={scanning()}
						fallback={
							<section class="panel scan-start">
								<Scan size={48} />
								<h2 class="card-title">{m.scan_camera_intro()}</h2>
								<Button
									size="lg"
									disabled={busy()}
									onClick={() => {
										setCameraError(undefined)
										setError(undefined)
										setScanning(true)
									}}
								>
									<Camera /> {m.scan_camera_start()}
								</Button>
								<Show when={cameraError()}>
									<p role="alert" class="error-text">
										{cameraError()}
									</p>
								</Show>
							</section>
						}
					>
						<div class="stack">
							<CameraScanner
								embedded
								paused={busy()}
								onCode={(raw) => void lookup(raw)}
								onError={(message) => {
									setScanning(false)
									setCameraError(message)
								}}
							/>
							<div class="row">
								<p class="hint grow">{m.scan_camera_hint()}</p>
								<Button variant="outline" onClick={() => setScanning(false)}>
									{m.scan_camera_stop()}
								</Button>
							</div>
						</div>
					</Show>
				</Show>

				<form class="stack gap-3" noValidate onSubmit={onTyped}>
					<div class="scan-entry">
						<label for="scan-code" class="label-text">
							{m.scan_code_label()}
						</label>
						<input
							id="scan-code"
							class="input mono code-input"
							autocomplete="off"
							autocapitalize="characters"
							enterkeyhint="search"
							spellcheck={false}
							value={code()}
							readOnly={busy()}
							onFocus={() => setScanning(false)}
							onInput={(e) => {
								setCode(e.currentTarget.value)
								setError(undefined)
							}}
							aria-describedby="scan-code-hint"
						/>
						<Button
							type="submit"
							size="lg"
							variant={support() === 'yes' ? 'outline' : 'default'}
							disabled={busy() || !code().trim()}
						>
							<Search /> {m.scan_code_submit()}
						</Button>
					</div>
					<Show when={busy()}>
						<p role="status">{m.scan_searching()}</p>
					</Show>
					<Show when={error()}>
						<p role="alert" class="error-text">
							{error()}
						</p>
					</Show>
					<p id="scan-code-hint" class="hint">
						{m.scan_code_hint()}
					</p>
				</form>
				<Show when={support() === 'no'}>
					<p class="note">{m.scan_unsupported()}</p>
				</Show>
			</Show>
			<Show when={canPlace()}>
				<Link to="/items/place" class="row link small scan-shelf">
					<Package /> {m.place_scan_link()}
				</Link>
			</Show>
			<Show when={canAdd()}>
				<Link to="/items/shelf" class="row link small scan-shelf">
					<Book /> {m.shelf_link()}
				</Link>
			</Show>
		</div>
	)
}
