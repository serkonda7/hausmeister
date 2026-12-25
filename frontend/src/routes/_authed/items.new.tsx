// The item is created first; photos are uploaded once it exists. A failed
// upload keeps the item and the photos and offers a retry.
// "Save and add next" mounts a fresh form that keeps type, place, owner and
// visibility; ?from=<itemId> prefills the form with a copy of that item.
import { createForm } from '@tanstack/solid-form'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import { goToLogin, isSignedOutError } from 'shared/src/error-text'
import { activeFields, type FieldDefinition } from 'shared/src/item-types/fields'
import { flattenTree } from 'shared/src/item-types/tree'
import { parseItemsError } from 'shared/src/items/errors'
import type { ItemDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import {
	createEffect,
	createSignal,
	For,
	type JSX,
	onCleanup,
	onMount,
	Show,
	untrack,
} from 'solid-js'
import { createStore } from 'solid-js/store'
import { uploadFile } from '~/components/attachments/upload-client'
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
import {
	containerName,
	LocationPicker,
	type Placement,
	placementInput,
} from '~/components/items/location-picker'
import { isMissing, NotFoundCard } from '~/components/items/not-found'
import { OwnerSelect, type OwnerValue } from '~/components/items/owner-picker'
import { ItemPageBreadcrumbs } from '~/components/items/page-breadcrumbs'
import { useRefreshItems } from '~/components/items/use-item-write'
import { VisibilityChoice } from '~/components/items/visibility-choice'
import { Button, buttonVariants } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { Icon, type IconName } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { itemTypeQuery, itemTypesQuery } from '~/lib/item-types/queries'
import { duplicateValues } from '~/lib/items/duplicate'
import {
	type BaseErrors,
	emptyBaseValues,
	type ItemBaseValues,
	parseBaseValues,
} from '~/lib/items/form'
import {
	fieldSuggestionsQuery,
	itemQuery,
	locationsQuery,
	principalsQuery,
	tagsQuery,
} from '~/lib/items/queries'
import { rpc } from '~/lib/rpc'
import { actionErrorText, runAction } from '~/lib/run-action'
import { id, str } from '~/lib/search-params'

type NewItemSearch = {
	type?: string
	loc?: string
	container?: string
	/** A scanned ISBN-13 without a match: a type with an ISBN field, filled in by lookup. */
	isbn?: string
	/** Duplicate this item: prefill the form with its values. */
	from?: string
}

const parseSearch = (raw: Record<string, unknown>): NewItemSearch => ({
	type: id(raw.type),
	loc: id(raw.loc),
	container: id(raw.container),
	isbn: str(raw.isbn, 20, 1),
	from: id(raw.from),
})

const LAST_TYPE_KEY = 'hm.lastTypeId'

export const Route = createFileRoute('/_authed/items/new')({
	validateSearch: parseSearch,
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'items.write')) throw notFound()
	},
	loaderDeps: ({ search }) => ({ type: search.type, from: search.from }),
	loader: async ({ context, deps }) => {
		const qc = context.queryClient
		const prefetchType = (typeId: string) => {
			void qc.prefetchQuery(itemTypeQuery(typeId))
			void qc.prefetchQuery(fieldSuggestionsQuery(typeId))
		}
		if (deps.type) prefetchType(deps.type)
		// The item to copy: fetched fresh. null = missing or not visible (404).
		const source = deps.from
			? qc.fetchQuery(itemQuery(deps.from)).then(
					(d) => {
						if (!d.type.archived) prefetchType(d.item.typeId)
						return d
					},
					(err) => {
						if (isMissing(err, ['ITEM_NOT_FOUND'])) return null
						throw err
					},
				)
			: undefined
		const [item] = await Promise.all([
			source,
			qc.ensureQueryData(itemTypesQuery(false)),
			qc.ensureQueryData(locationsQuery()),
			qc.ensureQueryData(principalsQuery()),
			qc.ensureQueryData(tagsQuery()),
		])
		return { source: item }
	},
	head: () => ({ meta: [{ title: `${m.nav_add_item()} · ${m.app_name()}` }] }),
	component: NewItemPage,
})

type Photo = { file: File; url: string }

/** What one form starts with. */
type FormStart = {
	typeId: string | null
	/** Don't preselect the last used type. */
	noLastType?: boolean
	/** ISBN to look up right away. */
	isbn?: string
	base: ItemBaseValues
	attributes: Record<string, unknown>
	place: Placement
	containerName?: string
	itemNames?: Record<string, string>
	owner: OwnerValue
	visibility: 'household' | 'private'
	/** The item being duplicated, with what was left out. */
	copyOf?: { id: string; name: string; notes: string[] }
	/** The item saved just before, when adding one after another. */
	previous?: { id: string; name: string }
}

function NewItemPage() {
	const ctx = Route.useRouteContext()
	const search = Route.useSearch()
	const loaded = Route.useLoaderData()
	const navigate = useNavigate()
	const qc = useQueryClient()

	// Read once: later changes of the URL don't touch a form in progress.
	function firstStart(): FormStart | null {
		const s = search()
		const user = ctx().user
		if (s.from) {
			const source: ItemDetail | null | undefined = loaded().source
			if (!source) return null
			const locations = new Set(
				flattenTree(qc.getQueryData(locationsQuery().queryKey) ?? []).map((l) => l.id),
			)
			const users = qc.getQueryData(principalsQuery().queryKey)?.users ?? []
			const copy = duplicateValues(source, {
				userId: user.id,
				canAssign: (uid) =>
					uid === user.id || (user.admin && users.some((u) => u.id === uid && u.canOwn)),
				canSeeLocation: (lid) => locations.has(lid),
			})
			return {
				...copy,
				noLastType: true,
				containerName: containerName(source),
				copyOf: { id: source.item.id, name: source.item.name, notes: copy.notes },
			}
		}
		return {
			typeId: s.type ?? null,
			noLastType: !!(s.type || s.isbn),
			isbn: s.isbn,
			base: emptyBaseValues(),
			attributes: {},
			place: {
				locationId: s.container ? null : (s.loc ?? null),
				containerItemId: s.container ?? null,
			},
			owner: { ownerKind: 'user', ownerId: user.id },
			visibility: 'household',
		}
	}
	const [start, setStart] = createSignal(firstStart())

	function addNext(next: FormStart) {
		setStart(next)
		// A reload or a later form must not be prefilled from the URL again.
		void navigate({ to: '/items/new', search: {}, replace: true, resetScroll: false })
	}

	return (
		<Show when={start()} keyed fallback={<NotFoundCard kind="item" />}>
			{(s) => <NewItemForm start={s} onNext={addNext} />}
		</Show>
	)
}

function NewItemForm(props: { start: FormStart; onNext: (next: FormStart) => void }) {
	// Never changes: every new start mounts a new form.
	const init = untrack(() => props.start)
	const ctx = Route.useRouteContext()
	const navigate = useNavigate()
	const qc = useQueryClient()
	const refreshItems = useRefreshItems()
	const types = useQuery(() => itemTypesQuery(false))

	const [typeId, setTypeId] = createSignal<string | null>(init.typeId)
	const type = useQuery(() => ({ ...itemTypeQuery(typeId() ?? ''), enabled: !!typeId() }))
	const [base, setBase] = createStore(init.base)
	const [errors, setErrors] = createSignal<BaseErrors>({})
	const [typeError, setTypeError] = createSignal<string>()
	const [owner, setOwner] = createSignal<OwnerValue>(init.owner)
	const [visibility, setVisibility] = createSignal(init.visibility)
	const [place, setPlace] = createSignal<Placement>(init.place)
	const [photos, setPhotos] = createSignal<Photo[]>([])
	const [busy, setBusy] = createSignal(false)
	const [created, setCreated] = createSignal<{ id: string; name: string } | null>(null)
	/** The chosen save button, kept for upload retries. */
	const [thenNext, setThenNext] = createSignal(false)
	const [uploadError, setUploadError] = createSignal<string | null>(null)
	const [uploadStatus, setUploadStatus] = createSignal('')
	const [touched, setTouched] = createSignal(false)
	// Filled after mounting, so the status region announces it.
	const [previous, setPrevious] = createSignal<FormStart['previous']>()
	let disposed = false
	onCleanup(() => (disposed = true))

	// Select a type only when the ISBN-capable choice is unambiguous.
	createEffect(() => {
		if (typeId() || !init.isbn) return
		const candidates = flattenTree(types.data ?? []).filter((t) => t.hasIsbn)
		if (candidates.length === 1) setTypeId(candidates[0]!.id)
	})
	// Remember the last type for the next quick add.
	createEffect(() => {
		if (typeId() || init.noLastType) return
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
		defaultValues: { attributes: init.attributes },
		onSubmit: ({ value }) => save(value.attributes),
	}))

	useUnsavedChanges(() => touched() && !created())

	// After "save and add next": report it and go to the first field.
	let focusPending = !!init.previous
	onMount(() => {
		if (init.previous) setTimeout(() => setPrevious(init.previous))
	})
	createEffect(() => {
		if (!focusPending || (typeId() && !type.data)) return
		focusPending = false
		const field = isbnField() ? 'isbn-fill' : 'new-name'
		setTimeout(() => document.getElementById(field)?.focus())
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
		if (busy() || form.state.isSubmitting) return
		if (created()) return void uploadAll()
		setThenNext((e.submitter as HTMLButtonElement | null)?.value === 'next')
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
		if (!r) return void setBusy(false)
		try {
			localStorage.setItem(LAST_TYPE_KEY, tid)
		} catch {
			// ignore
		}
		// Still busy until the photos are up: no second click in between.
		setCreated({ id: r.id, name: rest.name })
		await Promise.all([refreshItems(), qc.invalidateQueries({ queryKey: ['tags'] })])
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
			const r = await uploadFile(c.id, 'photo', p.file)
			if (!r.ok) {
				if (isSignedOutError(r.error)) return goToLogin()
				setUploadError(actionErrorText(r.error))
				setUploadStatus('')
				setBusy(false)
				return
			}
			removePhoto(0)
		}
		setUploadStatus('')
		await qc.invalidateQueries({ queryKey: ['items'] })
		if (disposed) return
		if (thenNext()) return void startNext()
		setBusy(false)
		await navigate({ to: '/items/$itemId', params: { itemId: c.id } })
	}

	/** A fresh form for the next item: type, place, owner and visibility stay. */
	async function startNext() {
		const c = created()
		if (!c) return
		setBusy(true)
		// The container picker needs the name of the chosen container.
		const name = place().containerItemId
			? await qc.fetchQuery(itemQuery(c.id)).then(containerName, () => undefined)
			: undefined
		if (disposed) return
		props.onNext({
			typeId: typeId(),
			noLastType: true,
			base: emptyBaseValues(),
			attributes: {},
			place: place(),
			containerName: name,
			owner: owner(),
			visibility: visibility(),
			previous: c,
		})
	}

	let camera!: HTMLInputElement
	let picker!: HTMLInputElement

	return (
		<div class="new-item stack">
			<ItemPageBreadcrumbs current={m.nav_add_item()} />
			<PageHeader title={m.nav_add_item()} />

			<Show when={init.copyOf}>
				{(source) => (
					<div class="soft-box">
						<p>
							{m.item_copy_of()}{' '}
							<Link
								to="/items/$itemId"
								params={{ itemId: source().id }}
								class="link-underlined break"
							>
								{source().name}
							</Link>
						</p>
						<p class="hint">{m.item_copy_left_out()}</p>
						<For each={source().notes}>{(note) => <p class="hint">{note}</p>}</For>
					</div>
				)}
			</Show>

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
								<Show
									when={thenNext()}
									fallback={
										<Link
											class={buttonVariants({ variant: 'outline' })}
											to="/items/$itemId"
											params={{ itemId: c().id }}
										>
											{m.item_new_continue_without_photo()}
										</Link>
									}
								>
									<Button
										variant="outline"
										disabled={busy()}
										onClick={() => void startNext()}
									>
										{m.item_new_continue_without_photo()}
									</Button>
								</Show>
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
							initial={init.isbn}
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
								itemName={(id) => init.itemNames?.[id]}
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
								containerName={
									place().containerItemId === init.place.containerItemId
										? init.containerName
										: undefined
								}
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
						<Show when={!created()}>
							<Button
								type="submit"
								name="then"
								value="next"
								variant="secondary"
								size="lg"
								class="save-next"
								disabled={busy() || !types.data?.length}
							>
								{m.item_new_save_next()}
							</Button>
						</Show>
						<Link
							to="/items"
							class={buttonVariants({ variant: 'outline', size: 'lg' })}
						>
							{m.common_cancel()}
						</Link>
					</div>
					<p role="status" class="success-text break">
						<Show when={previous()}>
							{(p) => (
								<>
									{m.item_new_created()}{' '}
									<Link
										to="/items/$itemId"
										params={{ itemId: p().id }}
										class="link-underlined"
									>
										{p().name}
									</Link>
								</>
							)}
						</Show>
					</p>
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
