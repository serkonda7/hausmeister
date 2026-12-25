// A site's pictures: then/now comparison or the cover, the grid below it, upload,
// and the viewer in which editors describe and arrange a photo.
import { SegmentedControl } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { PHOTO_COMPARE, PHOTO_GROUP_MAX, sitePhotoUrl } from 'shared/src/sites/constants'
import { groupPhotos } from 'shared/src/sites/photo-groups'
import type { SiteDetail, SitePhotoRow } from 'shared/src/sites/types'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { uploadSitePhoto } from '~/components/attachments/upload-client'
import { UploadQueue } from '~/components/attachments/upload-queue'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { useChangeScope, useFormChanges } from '~/components/unsaved-changes'
import { rpc } from '~/lib/rpc'
import { invalidateSites } from '~/lib/sites/queries'
import { CompareSlider } from './compare-slider'
import { field } from './form-dialog'
import { PhotoGrid } from './photo-grid'
import { useSiteWrite } from './use-site-write'

const compareLabel = (role: (typeof PHOTO_COMPARE)[number]) =>
	role === 'then' ? m.site_compare_then() : m.site_compare_now()

/** The photos as the grid shows them; the viewer pages in this order. */
const shownPhotos = (site: SiteDetail) => groupPhotos(site.photos).flatMap((g) => g.photos)

const photoAlt = (site: SiteDetail, p: SitePhotoRow) =>
	p.caption ??
	m.attachments_photo_alt({ n: shownPhotos(site).indexOf(p) + 1, total: site.photos.length })

/** The groups already used at this site, to suggest them. */
const groupOptions = (site: SiteDetail) =>
	groupPhotos(site.photos).flatMap((g) => (g.group ? [{ value: g.group, label: g.group }] : []))

export function SitePhotos(props: {
	site: SiteDetail
	/** The photo in the viewer (owned by the page). */
	openId: string | undefined
	onOpen: (id: string | undefined) => void
}) {
	const canEdit = () => props.site.level !== 'view'
	const then = () => props.site.photos.find((p) => p.compare === 'then')
	const now = () => props.site.photos.find((p) => p.compare === 'now')
	const cover = () => props.site.photos[0]
	const [adding, setAdding] = createSignal(false)
	const [uploadGroup, setUploadGroup] = createSignal('')
	const [uploading, setUploading] = createSignal(false)
	const grouped = () => props.site.photos.some((p) => p.group)
	const { qc } = useSiteWrite()

	return (
		<section class="stack gap-3" aria-label={m.attachments_photos()}>
			<Show
				when={then() && now()}
				fallback={
					<Show when={cover()}>
						{(p) => (
							<figure class="site-cover">
								<button
									type="button"
									class="focus-ring"
									onClick={() => props.onOpen(p().id)}
								>
									<img
										src={sitePhotoUrl(p().id)}
										alt={photoAlt(props.site, p())}
									/>
								</button>
								<Credit photo={p()} />
							</figure>
						)}
					</Show>
				}
			>
				<figure class="stack gap-1">
					<CompareSlider then={then()!} now={now()!} name={props.site.name} />
					<Credit photo={then()!} label={m.site_compare_then()} />
					<Credit photo={now()!} label={m.site_compare_now()} />
				</figure>
			</Show>

			<Show when={props.site.photos.length > 1 || (then() && now()) || grouped()}>
				<PhotoGrid photos={props.site.photos}>
					{(p) => (
						<>
							<button
								type="button"
								class="photo-tile focus-ring"
								onClick={() => props.onOpen(p.id)}
							>
								<img
									src={sitePhotoUrl(p.id, 'thumb')}
									alt={photoAlt(props.site, p)}
									loading="lazy"
									decoding="async"
								/>
							</button>
							<Show when={p.compare ?? (p.id === cover()?.id ? 'cover' : undefined)}>
								{(role) => (
									<span class="photo-badge">
										{role() === 'cover'
											? m.attachments_cover()
											: compareLabel(role() as 'then' | 'now')}
									</span>
								)}
							</Show>
						</>
					)}
				</PhotoGrid>
			</Show>

			<Show when={!props.site.photos.length && !canEdit()}>
				<p class="hint">{m.attachments_photos_empty()}</p>
			</Show>
			<Show when={canEdit()}>
				<Button
					variant="outline"
					class="self-start"
					aria-expanded={adding()}
					onClick={() => setAdding(!adding())}
				>
					<Icon name="upload" size={16} />
					{m.site_photos_add()}
				</Button>
				<Show when={adding()}>
					<div class="inline-fields">
						<FormRow
							id="photo-upload-group"
							label={m.site_photo_group()}
							hint={m.site_photos_group_hint()}
						>
							{(a) => (
								<Combobox
									freeText
									id={a.id}
									describedBy={a['aria-describedby']}
									options={groupOptions(props.site)}
									value={uploadGroup()}
									maxLength={PHOTO_GROUP_MAX}
									onChange={setUploadGroup}
									// Waiting files take the group when their turn comes.
									disabled={uploading()}
								/>
							)}
						</FormRow>
					</div>
					<UploadQueue
						kinds={['photo']}
						onBusyChange={setUploading}
						upload={async (file, _kind, onProgress) => {
							const r = await uploadSitePhoto(
								props.site.id,
								file,
								uploadGroup().trim(),
								onProgress,
							)
							if (r.ok) await invalidateSites(qc)
							return r
						}}
					/>
				</Show>
			</Show>

			<Viewer site={props.site} openId={props.openId} onOpen={props.onOpen} />
		</section>
	)
}

function Credit(props: { photo: SitePhotoRow; label?: string }) {
	const parts = () => [props.photo.caption, props.photo.credit].filter(Boolean).join(' · ')
	return (
		<Show when={parts()}>
			<figcaption class="fine-print break">
				<Show when={props.label}>{`${props.label}: `}</Show>
				{parts()}
			</figcaption>
		</Show>
	)
}

function Viewer(props: {
	site: SiteDetail
	openId: string | undefined
	onOpen: (id: string | undefined) => void
}) {
	const { Scope, discard } = useChangeScope()
	const shown = createMemo(() => shownPhotos(props.site))
	const index = createMemo(() => shown().findIndex((p) => p.id === props.openId))
	const photo = () => shown()[index()]
	const title = () => m.attachments_photo_title({ n: index() + 1, total: shown().length })
	const go = (id: string | undefined) => discard(() => props.onOpen(id))

	return (
		<Modal open={!!photo()} onClose={() => go(undefined)} title={title()} class="photo-viewer">
			<Show when={photo()?.id} keyed>
				{(_id) => (
					<div class="stack gap-3">
						<a href={sitePhotoUrl(photo()!.id)} target="_blank" rel="noopener">
							<img
								src={sitePhotoUrl(photo()!.id)}
								alt={photoAlt(props.site, photo()!)}
							/>
						</a>
						<Show when={props.site.photos.length > 1}>
							<div class="split">
								<Button
									variant="outline"
									size="icon"
									aria-label={m.attachments_previous()}
									disabled={index() === 0}
									onClick={() => go(shown()[index() - 1]?.id)}
								>
									<Icon name="chevron-left" size={16} />
								</Button>
								<Button
									variant="outline"
									size="icon"
									aria-label={m.attachments_next()}
									disabled={index() >= props.site.photos.length - 1}
									onClick={() => go(shown()[index() + 1]?.id)}
								>
									<Icon name="chevron-right" size={16} />
								</Button>
							</div>
						</Show>
						<Show
							when={props.site.level !== 'view'}
							fallback={<Details photo={photo()!} />}
						>
							<Scope>
								<PhotoForm
									site={props.site}
									photo={photo()!}
									index={index()}
									onOpen={props.onOpen}
								/>
							</Scope>
						</Show>
					</div>
				)}
			</Show>
		</Modal>
	)
}

function Details(props: { photo: SitePhotoRow }) {
	const rows = () =>
		[
			[m.site_photo_caption(), props.photo.caption],
			[m.site_photo_group(), props.photo.group],
			[m.site_photo_credit(), props.photo.credit],
			[m.site_photo_dated(), props.photo.dated],
		].filter((r): r is [string, string] => !!r[1])
	return (
		<dl class="facts">
			<For each={rows()}>
				{([label, value]) => (
					<>
						<dt class="hint">{label}</dt>
						<dd class="break">{value}</dd>
					</>
				)}
			</For>
		</dl>
	)
}

function PhotoForm(props: {
	site: SiteDetail
	photo: SitePhotoRow
	index: number
	onOpen: (id: string | undefined) => void
}) {
	const { write, busy } = useSiteWrite()
	const changes = useFormChanges()

	async function save(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault()
		const data = new FormData(e.currentTarget)
		const role = field(data, 'compare')
		const ok = await write(
			() =>
				rpc.sites.updatePhoto({
					id: props.photo.id,
					caption: field(data, 'caption') || null,
					group: field(data, 'group') || null,
					credit: field(data, 'credit') || null,
					dated: field(data, 'dated') || null,
					compare: role === 'then' || role === 'now' ? role : null,
				}),
			{ success: m.site_photo_saved() },
		)
		if (ok) changes.reset()
	}

	const [role, setRole] = createSignal<string>(props.photo.compare ?? 'none')
	const [group, setGroup] = createSignal(props.photo.group ?? '')

	/** The photos it can change places with. */
	const peers = () => props.site.photos.filter((p) => p.group === props.photo.group)
	const place = () => peers().findIndex((p) => p.id === props.photo.id)
	const move = (direction: 'back' | 'forward') =>
		void write(() => rpc.sites.movePhoto({ id: props.photo.id, direction }))

	async function remove() {
		const photos = shownPhotos(props.site)
		const next = photos[props.index + 1] ?? photos[props.index - 1]
		const id = props.photo.id
		await write(() => rpc.sites.deletePhoto({ id }), {
			success: m.attachments_deleted(),
			done: () => {
				changes.reset()
				props.onOpen(next?.id)
			},
		})
	}

	return (
		<form ref={changes.ref} class="stack gap-3 inline-fields" onSubmit={save}>
			<FormRow id="photo-caption" label={m.site_photo_caption()}>
				{(a) => (
					<Input
						{...a}
						name="caption"
						maxLength={300}
						value={props.photo.caption ?? ''}
					/>
				)}
			</FormRow>
			<FormRow id="photo-group" label={m.site_photo_group()}>
				{(a) => (
					<Combobox
						freeText
						id={a.id}
						describedBy={a['aria-describedby']}
						name="group"
						options={groupOptions(props.site)}
						value={group()}
						maxLength={PHOTO_GROUP_MAX}
						onChange={setGroup}
					/>
				)}
			</FormRow>
			<FormRow id="photo-credit" label={m.site_photo_credit()}>
				{(a) => (
					<Input {...a} name="credit" maxLength={200} value={props.photo.credit ?? ''} />
				)}
			</FormRow>
			<FormRow id="photo-dated" label={m.site_photo_dated()} hint={m.site_photo_dated_hint()}>
				{(a) => (
					<Input {...a} name="dated" maxLength={60} value={props.photo.dated ?? ''} />
				)}
			</FormRow>
			<div class="stack">
				<span id="photo-compare" class="label-text">
					{m.site_photo_compare()}
				</span>
				<SegmentedControl
					name="compare"
					labelledBy="photo-compare"
					class="self-start"
					options={[
						{ value: 'none', label: m.site_photo_compare_none() },
						...PHOTO_COMPARE.map((c) => ({ value: c, label: compareLabel(c) })),
					]}
					value={role()}
					onChange={setRole}
				/>
				<p class="hint">{m.site_photo_compare_hint()}</p>
			</div>
			<Show when={props.site.photos.length > 1}>
				<div class="cluster">
					<Button
						variant="outline"
						disabled={busy() || place() === 0}
						onClick={() => move('back')}
					>
						{m.site_photo_move_back()}
					</Button>
					<Button
						variant="outline"
						disabled={busy() || place() === peers().length - 1}
						onClick={() => move('forward')}
					>
						{m.site_photo_move_forward()}
					</Button>
				</div>
			</Show>
			<div class="cluster">
				<Button type="submit" disabled={busy()}>
					{m.common_save()}
				</Button>
				<Show when={props.index > 0}>
					<Button
						variant="outline"
						disabled={busy()}
						onClick={() =>
							void write(() => rpc.sites.setCoverPhoto({ id: props.photo.id }), {
								success: m.attachments_cover_set(),
							})
						}
					>
						{m.attachments_set_cover()}
					</Button>
				</Show>
				<ConfirmButton
					label={m.attachments_delete()}
					question={m.site_photo_delete_question()}
					destructive
					size="default"
					variant="destructive"
					onConfirm={remove}
				/>
			</div>
		</form>
	)
}
