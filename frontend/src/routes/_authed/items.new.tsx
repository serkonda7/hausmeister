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
import { createEffect, createSignal, For, type JSX, onCleanup, Show } from 'solid-js'
import { createStore } from 'solid-js/store'
import { attachmentErrorText } from '~/components/attachments/errors'
import { downscaleForUpload, uploadFile } from '~/components/attachments/upload-client'
import { AttributeFields } from '~/components/item-types/attribute-fields'
import { typeOptions } from '~/components/item-types/type-options'
import { type FoundBook, IsbnFill } from '~/components/items/isbn-fill'
import {
	AcquisitionFields,
	applyAttributeErrors,
	focusFirstError,
	ItemBaseFields,
	NameField,
} from '~/components/items/item-form'
import { LocationPicker, type Placement, placementInput } from '~/components/items/location-picker'
import { OwnerSelect, type OwnerValue } from '~/components/items/owner-picker'
import { ItemPageBreadcrumbs } from '~/components/items/page-breadcrumbs'
import { VisibilityChoice } from '~/components/items/visibility-choice'
import { Button, buttonVariants } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { Icon, type IconName } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { itemTypeQuery, itemTypesQuery } from '~/lib/item-types/queries'
import { type BaseErrors, emptyBaseValues, parseBaseValues } from '~/lib/items/form'
import {
	fieldSuggestionsQuery,
	locationsQuery,
	principalsQuery,
	tagsQuery,
} from '~/lib/items/queries'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { id, str } from '~/lib/search-params'

type NewItemSearch = {
	type?: string
	loc?: string
	container?: string
	/** A scanned ISBN-13 without a match: a type with an ISBN field, filled in by lookup. */
	isbn?: string
}

const parseSearch = (raw: Record<string, unknown>): NewItemSearch => ({
	type: id(raw.type),
	loc: id(raw.loc),
	container: id(raw.container),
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
		if (deps.type) {
			void context.queryClient.prefetchQuery(itemTypeQuery(deps.type))
			void context.queryClient.prefetchQuery(fieldSuggestionsQuery(deps.type))
		}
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
	const [base, setBase] = createStore(emptyBaseValues())
	const [errors, setErrors] = createSignal<BaseErrors>({})
	const [typeError, setTypeError] = createSignal<string>()
	const [owner, setOwner] = createSignal<OwnerValue>({
		ownerKind: 'user',
		ownerId: ctx().user.id,
	})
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

	const isStock = () => type.data?.tracking === 'stock'
	let parsed: ReturnType<typeof parseBaseValues> | null = null

	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		if (busy()) return
		if (created()) return void uploadAll()
		setTypeError(typeId() ? undefined : m.item_error_type_required())
		parsed = parseBaseValues(base, { withPrice: true, stock: isStock() })
		setErrors(parsed.ok ? {} : parsed.errors)
		await form.handleSubmit()
		if (!typeId()) document.getElementById('new-type')?.focus()
		else if (!parsed.ok) focusFirstError('new', parsed.errors)
		else {
			const bad = activeFields(type.data?.effectiveFields ?? []).find(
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

	let camera!: HTMLInputElement
	let picker!: HTMLInputElement

	return (
		<div class="new-item stack">
			<ItemPageBreadcrumbs current={m.item_new_title()} />
			<PageHeader title={m.item_new_title()} />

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
				class="stack inline-fields new-item-form"
				noValidate
				onSubmit={onSubmit}
				onInput={() => setTouched(true)}
			>
				<div class="columns align-start">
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
						<FormRow
							id="new-type"
							label={m.item_field_type()}
							required
							error={typeError()}
						>
							{(a) => (
								<Combobox
									id="new-type"
									required
									placeholder={m.item_type_pick()}
									options={typeOptions(types.data ?? [])}
									value={typeId() ?? ''}
									describedBy={a['aria-describedby']}
									invalid={a['aria-invalid']}
									onChange={(id) => {
										setTypeId(id)
										setTypeError(undefined)
										setTouched(true)
									}}
									disabled={!!created()}
								/>
							)}
						</FormRow>
					</Show>

					<section class="stack new-photos" aria-labelledby="new-photos-h">
						<div class="stack">
							<h2 id="new-photos-h" class="label-text">
								{m.attachments_photos()}
							</h2>
							<div class="new-photo-actions row">
								<Button
									type="button"
									variant="secondary"
									disabled={busy() || !!created()}
									aria-label={m.item_new_take_photo()}
									onClick={() => camera.click()}
								>
									<Icon name="camera" size={18} />
									<span>{m.item_new_take_photo()}</span>
								</Button>
								<Button
									type="button"
									variant="outline"
									disabled={busy() || !!created()}
									aria-label={m.item_new_pick_photo()}
									onClick={() => picker.click()}
								>
									<Icon name="photo" size={18} />
									<span>{m.item_new_pick_photo()}</span>
								</Button>
							</div>
						</div>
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
												disabled={busy() || !!created()}
												onClick={() => removePhoto(i())}
											>
												<Icon name="x" size={16} />
											</button>
										</li>
									)}
								</For>
							</ul>
						</Show>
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
				</div>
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

				<Show
					when={
						type.data && activeFields(type.data.effectiveFields).length
							? type.data
							: null
					}
				>
					{(t) => (
						<FieldGroup title={m.item_type_fields({ type: t().name })} icon="category">
							<AttributeFields
								typeId={t().id}
								form={form}
								fields={t().effectiveFields}
								idPrefix="new-attr"
								disabled={!!created()}
							/>
						</FieldGroup>
					)}
				</Show>
				<div class="new-item-sections">
					<div class="stack">
						<FieldGroup
							title={isStock() ? m.item_new_stock_details() : m.item_new_details()}
							icon="file-text"
						>
							<ItemBaseFields
								idPrefix="new"
								values={base}
								set={setBase}
								errors={errors()}
								stock={isStock()}
								disabled={!!created()}
							/>
						</FieldGroup>
						<FieldGroup title={m.item_acquisition()} icon="receipt">
							<AcquisitionFields
								idPrefix="new"
								values={base}
								set={setBase}
								errors={errors()}
								disabled={!!created()}
							/>
						</FieldGroup>
					</div>
					<div class="stack">
						<FieldGroup title={m.item_new_location()} icon="map-pin">
							<LocationPicker
								id="new-place"
								compact
								value={place()}
								onChange={setPlace}
								disabled={!!created()}
							/>
						</FieldGroup>
						<FieldGroup title={m.item_new_access()} icon="user">
							<div class="stack">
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
						</FieldGroup>
					</div>
				</div>
				<div class="save-bar save-bar-sticky">
					<div class="cluster gap-2">
						<Button type="submit" size="lg" disabled={busy() || !types.data?.length}>
							{busy()
								? m.item_saving()
								: created()
									? m.attachments_retry()
									: m.common_save()}
						</Button>
						<Link
							to="/items"
							class={buttonVariants({ variant: 'outline', size: 'lg' })}
						>
							{m.common_cancel()}
						</Link>
					</div>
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

function FieldGroup(props: { title: string; icon: IconName; children: JSX.Element }) {
	return (
		<section class="new-group stack">
			<h2 class="row semibold">
				<Icon name={props.icon} size={19} />
				{props.title}
			</h2>
			{props.children}
		</section>
	)
}
