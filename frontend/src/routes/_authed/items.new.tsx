// Quick add: pick a type, take or choose a photo, enter the
// name, save. Everything else sits in "Weitere Angaben" on the same page,
// except fields the type requires: those show right below the name, so a
// first save never fails on a field the user could not see.
// The item is created first; photos are uploaded once it exists. A failed
// upload keeps the item and the photos and offers a retry.
import { createForm } from '@tanstack/solid-form'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useBlocker, useNavigate } from '@tanstack/solid-router'
import { MAX_FILE_BYTES } from 'shared/src/attachments/rules'
import { goToLogin } from 'shared/src/error-text'
import { activeFields, type FieldDefinition } from 'shared/src/item-types/fields'
import { flattenTree } from 'shared/src/item-types/tree'
import { parseItemsError } from 'shared/src/items/errors'
import { m } from 'shared/src/paraglide/messages'
import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js'
import { createStore } from 'solid-js/store'
import { attachmentErrorText } from '~/components/attachments/errors'
import { downscaleForUpload, uploadFile } from '~/components/attachments/upload-client'
import { AttributeFields } from '~/components/item-types/attribute-fields'
import { type FoundBook, IsbnFill } from '~/components/items/isbn-fill'
import {
	applyAttributeErrors,
	focusFirstError,
	ItemBaseFields,
	NameField,
} from '~/components/items/item-form'
import { LocationPicker, type Placement, placementInput } from '~/components/items/location-picker'
import { OwnerSelect, type OwnerValue } from '~/components/items/owner-picker'
import { ItemPageBreadcrumbs } from '~/components/items/page-breadcrumbs'
import { TypeChoice } from '~/components/items/type-choice'
import { VisibilityChoice } from '~/components/items/visibility-choice'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { itemTypeQuery, itemTypesQuery } from '~/lib/item-types/queries'
import { type BaseErrors, emptyBaseValues, parseBaseValues } from '~/lib/items/form'
import { locationsQuery, principalsQuery, tagsQuery } from '~/lib/items/queries'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { id, str } from '~/lib/search-params'

type NewItemSearch = {
	type?: string
	loc?: string
	container?: string
	/** A scanned code without a match: prefilled as the barcode. */
	barcode?: string
	/** A scanned ISBN-13 without a match: a type with an ISBN field, filled in by lookup. */
	isbn?: string
}

const parseSearch = (raw: Record<string, unknown>): NewItemSearch => ({
	type: id(raw.type),
	loc: id(raw.loc),
	container: id(raw.container),
	barcode: id(raw.barcode),
	isbn: str(raw.isbn, 20, 1),
})

const LAST_TYPE_KEY = 'hm.lastTypeId'

export const Route = createFileRoute('/_authed/items/new')({
	validateSearch: parseSearch,
	beforeLoad: ({ context }) => {
		if (context.user.role === 'guest') throw notFound()
	},
	loaderDeps: ({ search }) => ({ type: search.type }),
	loader: ({ context, deps }) => {
		if (deps.type) void context.queryClient.prefetchQuery(itemTypeQuery(deps.type))
		return Promise.all([
			context.queryClient.ensureQueryData(itemTypesQuery(false)),
			context.queryClient.ensureQueryData(locationsQuery()),
			context.queryClient.ensureQueryData(principalsQuery()),
			context.queryClient.ensureQueryData(tagsQuery()),
		])
	},
	head: () => ({ meta: [{ title: `${m.item_new_title()} · ${m.app_name()}` }] }),
	component: NewItemPage,
})

type Photo = { file: File; url: string }

function NewItemPage() {
	const ctx = Route.useRouteContext()
	const search = Route.useSearch()
	const navigate = useNavigate()
	const qc = useQueryClient()
	const types = useQuery(() => itemTypesQuery(false))

	const [typeId, setTypeId] = createSignal<string | null>(search().type ?? null)
	const type = useQuery(() => ({ ...itemTypeQuery(typeId() ?? ''), enabled: !!typeId() }))
	const [base, setBase] = createStore({ ...emptyBaseValues(), barcode: search().barcode ?? '' })
	const [errors, setErrors] = createSignal<BaseErrors>({})
	const [typeError, setTypeError] = createSignal<string>()
	const [owner, setOwner] = createSignal<OwnerValue>({ ownerKind: 'household', ownerId: null })
	const [visibility, setVisibility] = createSignal<'household' | 'private'>('household')
	const [place, setPlace] = createSignal<Placement>({
		locationId: search().container ? null : (search().loc ?? null),
		containerItemId: search().container ?? null,
	})
	const [photos, setPhotos] = createSignal<Photo[]>([])
	const [busy, setBusy] = createSignal(false)
	const [created, setCreated] = createSignal<{ id: string } | null>(null)
	const [uploadError, setUploadError] = createSignal<string | null>(null)
	const [uploadStatus, setUploadStatus] = createSignal('')
	const [touched, setTouched] = createSignal(false)
	const [moreOpen, setMoreOpen] = createSignal(
		!!(search().loc || search().container || search().barcode),
	)

	// Select a type only when the ISBN-capable choice is unambiguous.
	createEffect(() => {
		if (typeId() || search().type || !search().isbn) return
		const candidates = flattenTree(types.data ?? []).filter((t) => t.hasIsbn)
		if (candidates.length === 1) setTypeId(candidates[0]!.id)
	})
	// Remember the last type for the next quick add.
	createEffect(() => {
		if (typeId() || search().type || search().isbn) return
		try {
			const last = localStorage.getItem(LAST_TYPE_KEY)
			if (last && flattenTree(types.data ?? []).some((t) => t.id === last)) setTypeId(last)
		} catch {
			// storage unavailable: no preselection
		}
	})
	createEffect(() => {
		if (owner().ownerKind === 'household') setVisibility('household')
	})
	onCleanup(() => {
		for (const p of photos()) URL.revokeObjectURL(p.url)
	})

	// ISBN auto-fill: for types whose ISBN field names lookup sources.
	const isbnField = () =>
		activeFields(type.data?.effectiveFields ?? []).some(
			(f) =>
				f.kind === 'isbn' &&
				!!(f as Extract<FieldDefinition, { kind: 'isbn' }>).lookup?.length,
		)
	let autoName = ''
	function applyBook(r: FoundBook) {
		setTouched(true)
		if (!base.name.trim() || base.name === autoName) setBase('name', r.name)
		autoName = r.name
		const set = form.setFieldValue as (name: string, value: unknown) => void
		for (const [k, v] of Object.entries(r.attributes)) set(`attributes.${k}`, v)
	}

	const form = createForm(() => ({
		defaultValues: { attributes: {} as Record<string, unknown> },
		onSubmit: ({ value }) => save(value.attributes),
	}))

	useBlocker({
		shouldBlockFn: () => touched() && !created() && !window.confirm(m.item_leave_confirm()),
		enableBeforeUnload: () => touched() && !created(),
	})

	function addPhotos(list: FileList | null) {
		if (!list) return
		setTouched(true)
		setPhotos((p) => [
			...p,
			...[...list].map((file) => ({ file, url: URL.createObjectURL(file) })),
		])
	}
	function removePhoto(i: number) {
		const p = photos()[i]
		if (p) URL.revokeObjectURL(p.url)
		setPhotos((list) => list.filter((_, j) => j !== i))
	}

	let parsed: ReturnType<typeof parseBaseValues> | null = null

	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		if (busy()) return
		if (created()) return void uploadAll()
		setTypeError(typeId() ? undefined : m.item_error_type_required())
		parsed = parseBaseValues(base, { withPrice: true })
		setErrors(parsed.ok ? {} : parsed.errors)
		await form.handleSubmit()
		const required = new Set(requiredFields().map((f) => `attributes.${f.key}`))
		const attrsInvalid = Object.entries(form.state.fieldMeta ?? {}).some(
			([k, meta]) => !required.has(k) && (meta?.errors?.length ?? 0) > 0,
		)
		if ((!parsed.ok && Object.keys(parsed.errors).some((k) => k !== 'name')) || attrsInvalid)
			setMoreOpen(true)
		if (!typeId()) document.getElementsByName('new-type')[0]?.focus()
		else if (!parsed.ok) focusFirstError('new', parsed.errors)
		else {
			const bad = requiredFields().find(
				(f) => (form.state.fieldMeta?.[`attributes.${f.key}`]?.errors?.length ?? 0) > 0,
			)
			if (bad) document.getElementById(`new-attr-${bad.key}`)?.focus()
		}
	}

	async function save(attrs: Record<string, unknown>) {
		const tid = typeId()
		if (!tid || !parsed?.ok) return
		const keys = new Set(activeFields(type.data?.effectiveFields ?? []).map((f) => f.key))
		const attributes = Object.fromEntries(Object.entries(attrs).filter(([k]) => keys.has(k)))
		const { priceCents, ...rest } = parsed.data
		setBusy(true)
		const r = await runAction(
			() =>
				rpc.items.create({
					typeId: tid,
					...rest,
					priceCents: priceCents ?? null,
					attributes,
					owner: owner(),
					visibility: visibility(),
					...placementInput(place()),
				}),
			{
				onError: (err) => {
					const p = parseItemsError(err)
					if (p.code === 'ATTRIBUTES_INVALID') {
						const req = new Set(requiredFields().map((f) => f.key))
						if (Object.keys(p.fieldErrors).some((k) => !req.has(k))) setMoreOpen(true)
						applyAttributeErrors(form, p.fieldErrors, { idPrefix: 'new-attr' })
					}
					return false
				},
			},
		)
		setBusy(false)
		if (!r) return
		try {
			localStorage.setItem(LAST_TYPE_KEY, tid)
		} catch {
			// ignore
		}
		setCreated({ id: r.id })
		await Promise.all([
			qc.invalidateQueries({ queryKey: ['items'] }),
			qc.invalidateQueries({ queryKey: ['locations'] }),
			qc.invalidateQueries({ queryKey: ['tags'] }),
		])
		await uploadAll()
	}

	/** Uploads the remaining photos; stops at the first failure (the item stays). */
	async function uploadAll() {
		const c = created()
		if (!c) return
		setBusy(true)
		setUploadError(null)
		while (photos().length) {
			const p = photos()[0]!
			setUploadStatus(m.item_new_uploading({ total: photos().length }))
			const file = await downscaleForUpload(p.file, 'photo')
			const r =
				file.size > MAX_FILE_BYTES
					? ({ ok: false, code: 'ATTACHMENTS_TOO_LARGE', status: 413 } as const)
					: await uploadFile(c.id, 'photo', file, () => {})
			if (!r.ok) {
				if (r.code === 'Not authenticated') return goToLogin()
				setUploadError(attachmentErrorText(r.code))
				setUploadStatus('')
				setBusy(false)
				return
			}
			removePhoto(0)
		}
		setUploadStatus('')
		setBusy(false)
		await qc.invalidateQueries({ queryKey: ['items'] })
		await navigate({ to: '/items/$itemId', params: { itemId: c.id } })
	}

	// Required active fields go next to the name; the rest into "Weitere Angaben".
	const requiredFields = () =>
		activeFields(type.data?.effectiveFields ?? []).filter((f) => f.required)
	const optionalFields = () =>
		(type.data?.effectiveFields ?? []).filter((f) => !(f.required && !f.hidden))

	let camera!: HTMLInputElement
	let picker!: HTMLInputElement

	return (
		<div class="stack gap-4">
			<ItemPageBreadcrumbs current={m.item_new_title()} />
			<header class="page-header cluster">
				<h1 class="page-title">{m.item_new_title()}</h1>
				<Link to="/items" class="push-right link small">
					{m.common_cancel()}
				</Link>
			</header>

			<Show when={created()}>
				{(c) => (
					<div role="alert" class="danger-box">
						<Show
							when={uploadError()}
							fallback={<p class="small">{uploadStatus() || m.item_new_saved()}</p>}
						>
							<p class="label-text">{m.item_new_upload_failed()}</p>
							<p class="error-text">{uploadError()}</p>
							<div class="cluster">
								<Button onClick={() => void uploadAll()} disabled={busy()}>
									{m.attachments_retry()}
								</Button>
								<Link
									class={buttonVariants({ variant: 'outline' })}
									to="/items/$itemId"
									params={{ itemId: c().id }}
								>
									{m.item_new_continue_without_photo()}
								</Link>
							</div>
						</Show>
					</div>
				)}
			</Show>

			<form
				class="stack gap-5"
				noValidate
				onSubmit={onSubmit}
				onInput={() => setTouched(true)}
			>
				<Show
					when={(types.data ?? []).length > 0}
					fallback={
						<p class="note">
							{m.item_new_no_types()}{' '}
							<Link to="/admin/types/new" class="link-underlined">
								{m.item_new_create_type()}
							</Link>
						</p>
					}
				>
					<TypeChoice
						name="new-type"
						types={types.data ?? []}
						value={typeId()}
						onChange={(id) => {
							setTypeId(id)
							setTypeError(undefined)
							setTouched(true)
						}}
						error={typeError()}
						disabled={!!created()}
					/>
				</Show>

				<section class="page-section" aria-labelledby="new-photos-h">
					<h2 id="new-photos-h" class="label-text">
						{m.attachments_photos()}
					</h2>
					<Show when={photos().length}>
						<ul class="photo-picks" aria-label={m.item_new_selected_photos()}>
							<For each={photos()}>
								{(p, i) => (
									<li class="relative">
										<img
											src={p.url}
											alt={m.attachments_photo_alt({
												n: i() + 1,
												total: photos().length,
											})}
										/>
										<button
											type="button"
											class="photo-remove focus-ring"
											aria-label={m.item_new_remove_photo({ n: i() + 1 })}
											disabled={busy()}
											onClick={() => removePhoto(i())}
										>
											<Icon name="x" size={16} />
										</button>
									</li>
								)}
							</For>
						</ul>
					</Show>
					<div class="cluster">
						<Button
							type="button"
							variant="secondary"
							disabled={busy()}
							onClick={() => camera.click()}
						>
							{m.attachments_take_photo()}
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={busy()}
							onClick={() => picker.click()}
						>
							{m.item_new_pick_photo()}
						</Button>
					</div>
					<input
						ref={camera}
						type="file"
						accept="image/*"
						capture="environment"
						class="sr-only"
						tabIndex={-1}
						aria-hidden="true"
						onChange={(e) => {
							addPhotos(e.currentTarget.files)
							e.currentTarget.value = ''
						}}
					/>
					<input
						ref={picker}
						type="file"
						accept="image/*,.heic,.heif"
						multiple
						class="sr-only"
						tabIndex={-1}
						aria-hidden="true"
						data-testid="photo-input"
						onChange={(e) => {
							addPhotos(e.currentTarget.files)
							e.currentTarget.value = ''
						}}
					/>
				</section>

				<Show when={typeId() && isbnField() ? typeId() : null} keyed>
					{(tid) => (
						<IsbnFill
							typeId={tid}
							initial={search().isbn}
							onFound={applyBook}
							onIsbn={(isbn) => {
								const set = form.setFieldValue as (
									name: string,
									value: unknown,
								) => void
								for (const f of activeFields(type.data?.effectiveFields ?? []))
									if (f.kind === 'isbn') set(`attributes.${f.key}`, isbn)
							}}
							disabled={!!created()}
						/>
					)}
				</Show>

				<NameField
					id="new-name"
					value={base.name}
					onInput={(v) => setBase('name', v)}
					error={errors().name}
					disabled={!!created()}
				/>

				<Show when={requiredFields().length}>
					<AttributeFields
						form={form}
						fields={requiredFields()}
						idPrefix="new-attr"
						disabled={!!created()}
					/>
				</Show>

				<details
					class="more-fields"
					open={moreOpen()}
					onToggle={(e) => setMoreOpen(e.currentTarget.open)}
				>
					<summary class="focus-ring">{m.item_new_more()}</summary>
					<div class="stack gap-5 more-fields-body">
						<div class="columns">
							<div class="stack">
								<label for="new-owner" class="label-text">
									{m.item_field_owner()}
								</label>
								<OwnerSelect
									id="new-owner"
									user={ctx().user}
									value={owner()}
									onChange={setOwner}
									disabled={!!created()}
								/>
							</div>
							<VisibilityChoice
								name="new-visibility"
								value={visibility()}
								onChange={setVisibility}
								householdOwned={owner().ownerKind === 'household'}
								disabled={!!created()}
							/>
						</div>
						<LocationPicker
							id="new-place"
							value={place()}
							onChange={setPlace}
							disabled={!!created()}
						/>
						<ItemBaseFields
							idPrefix="new"
							values={base}
							set={setBase}
							errors={errors()}
							withPrice
							stock={type.data?.tracking === 'stock'}
							disabled={!!created()}
						/>
						<Show
							when={
								type.data && activeFields(optionalFields()).length
									? type.data
									: null
							}
						>
							{(t) => (
								<section class="page-section" aria-labelledby="new-attrs-h">
									<h2 id="new-attrs-h" class="medium">
										{m.item_type_fields({ type: t().name })}
									</h2>
									<AttributeFields
										form={form}
										fields={optionalFields()}
										idPrefix="new-attr"
										disabled={!!created()}
									/>
								</section>
							)}
						</Show>
					</div>
				</details>

				<div class="save-bar">
					<Button type="submit" size="lg" class="full-width-mobile" disabled={busy()}>
						{busy()
							? m.item_saving()
							: created()
								? m.attachments_retry()
								: m.common_save()}
					</Button>
					<Show when={uploadStatus()}>
						<p role="status" class="hint pad-top-sm">
							{uploadStatus()}
						</p>
					</Show>
				</div>
			</form>
		</div>
	)
}
