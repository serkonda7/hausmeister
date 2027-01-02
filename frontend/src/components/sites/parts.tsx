// The parts of a place with their own position: a numbered list, edited in a
// dialog. The numbers match the pins on the maps and follow from the order.
import { DropdownMenu, SegmentedControl } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import {
	SITE_HAZARDS,
	SITE_PART_ACCESS,
	SITE_PART_NAME_MAX,
	SITE_PART_NOTE_MAX,
	SITE_PARTS_MAX,
	type SiteHazard,
	type SitePartAccess,
} from 'shared/src/sites/constants'
import { shapeAnchor, SITE_SHAPES, type SiteShape } from 'shared/src/sites/shape'
import type { SiteDetail, SitePartRow } from 'shared/src/sites/types'
import { createMemo, createSignal, For, type JSX, Show, untrack } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import type { MapMarker } from '~/components/map/site-map'
import { Button, buttonVariants } from '~/components/ui/button'
import { Combobox, MultiCombobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { Icon, iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Textarea } from '~/components/ui/textarea'
import { rpc } from '~/lib/rpc'
import { siteAccessLabel, siteHazardLabel } from '~/lib/sites/labels'
import { field, FormDialog } from './form-dialog'
import { PartState } from './part-state'
import { PositionField } from './position-field'
import { type Coordinates, formatCoordinates, parseCoordinates, routeUrl } from './position-parse'
import { isComplete, ShapeField, shapeSize } from './shape-field'
import { useSiteWrite } from './use-site-write'

export const partAnchor = (id: string) => `part-${id}`

/** Numbered pins. Every call makes new elements: one map each. */
export const partMarkers = (parts: readonly SitePartRow[]): MapMarker[] =>
	parts.map((p, i) => ({
		id: p.id,
		lat: p.lat,
		lng: p.lng,
		label: `${i + 1}. ${p.name}`,
		gone: false,
		part: true,
		shape: p.shape,
		icon: (<span>{i + 1}</span>) as HTMLSpanElement,
	}))

const kindLabel = (kind: 'point' | SiteShape['kind']) =>
	({ point: m.site_shape_point, line: m.site_shape_line, area: m.site_shape_area })[kind]()

/** Also on the public page of a link. */
export function SitePartList(props: {
	parts: SitePartRow[]
	/** The part whose pin was tapped. */
	selected?: string
	onSelect: (id: string) => void
	actions?: (part: SitePartRow) => JSX.Element
}) {
	return (
		<ol>
			<For each={props.parts}>
				{(p, i) => (
					<li
						id={partAnchor(p.id)}
						class="part"
						aria-current={props.selected === p.id ? 'true' : undefined}
					>
						<button
							type="button"
							class="part-select focus-ring"
							aria-pressed={props.selected === p.id}
							onClick={() => props.onSelect(p.id)}
						>
							<span class="part-number">{i() + 1}</span>
							<span class="part-text">
								<span class="part-name medium break">{p.name}</span>
								<Show when={p.note}>
									<span class="small break pre-line">{p.note}</span>
								</Show>
								<PartState part={p} />
								<span class="fine-print">
									{p.shape
										? `${kindLabel(p.shape.kind)} · ${shapeSize(p.shape)}`
										: formatCoordinates(p)}
								</span>
							</span>
						</button>
						<a
							href={routeUrl(p)}
							class={buttonVariants({ variant: 'ghost', size: 'icon' })}
							target="_blank"
							rel="noopener noreferrer"
							aria-label={m.site_part_route_label({ name: p.name })}
							title={m.site_route()}
						>
							<Icon name="route" size={16} />
						</a>
						{props.actions?.(p)}
					</li>
				)}
			</For>
		</ol>
	)
}

export function SiteParts(props: {
	site: SiteDetail
	selected?: string
	onSelect: (id: string) => void
}) {
	const { write, busy } = useSiteWrite()
	const canEdit = () => props.site.level !== 'view'
	/** The part being edited, as it was when its dialog opened, or 'new'. */
	const [editing, setEditing] = createSignal<SitePartRow | 'new'>()
	const [deleting, setDeleting] = createSignal<SitePartRow>()
	/** Saving was tried with an unfinished line or area. */
	const [incomplete, setIncomplete] = createSignal(false)
	const part = () => {
		const e = editing()
		return e === 'new' ? undefined : e
	}

	async function save(data: FormData) {
		const drawn = field(data, 'shape')
		const shape: SiteShape | null = drawn ? JSON.parse(drawn) : null
		const name = field(data, 'name')
		if (shape && !isComplete(shape)) {
			setIncomplete(true)
			return false
		}
		const at = shape ? shapeAnchor(shape) : parseCoordinates(field(data, 'position'))
		if (!at || !name) {
			document.getElementById(at ? 'part-name' : 'part-position')?.focus()
			return false
		}
		const values = {
			name,
			note: field(data, 'note') || null,
			...at,
			shape,
			access: (field(data, 'access') || null) as SitePartAccess | null,
			hazards: data.getAll('hazards') as SiteHazard[],
		}
		const old = part()
		return write<unknown>(() =>
			old
				? rpc.sites.updatePart({ id: old.id, ...values })
				: rpc.sites.addPart({ siteId: props.site.id, ...values }),
		)
	}

	return (
		<Show when={props.site.parts.length || canEdit()}>
			<section class="page-section" aria-labelledby="site-parts">
				<div class="split">
					<h2 id="site-parts" class="section-title">
						{m.site_parts()}
					</h2>
					<Show when={canEdit()}>
						<Button
							variant="outline"
							size="sm"
							aria-label={m.site_part_add()}
							disabled={props.site.parts.length >= SITE_PARTS_MAX}
							onClick={() => setEditing('new')}
						>
							<Icon name="plus" size={16} />
							{m.common_add()}
						</Button>
					</Show>
				</div>
				<Show when={props.site.parts.length}>
					<SitePartList
						parts={props.site.parts}
						selected={props.selected}
						onSelect={props.onSelect}
						actions={(p) => (
							<Show when={canEdit()}>
								<DropdownMenu
									class={buttonVariants({ variant: 'ghost', size: 'icon' })}
									ariaLabel={m.site_part_actions({ name: p.name })}
									items={[
										{
											label: m.item_action_edit(),
											icon: iconOf('pencil'),
											onSelect: () => setEditing(p),
										},
										{
											label: m.site_part_delete(),
											icon: iconOf('trash'),
											danger: true,
											onSelect: () => setDeleting(p),
										},
									]}
								>
									<Icon name="dots-vertical" size={16} />
								</DropdownMenu>
							</Show>
						)}
					/>
				</Show>
				<Show when={canEdit()}>
					<FormDialog
						open={!!editing()}
						onClose={() => {
							setEditing(undefined)
							setIncomplete(false)
						}}
						class="wide-dialog"
						title={part() ? m.site_part_edit_title() : m.site_part_add()}
						submitLabel={m.common_save()}
						busy={busy()}
						onSubmit={save}
					>
						<PartFields part={part()} start={props.site} incomplete={incomplete()} />
					</FormDialog>
					<ConfirmDialog
						label={m.site_part_delete()}
						question={m.site_part_delete_question({ name: deleting()?.name ?? '' })}
						destructive
						open={!!deleting()}
						onClose={() => setDeleting(undefined)}
						onConfirm={() => {
							const { id } = deleting()!
							return write(() => rpc.sites.deletePart({ id }))
						}}
					/>
				</Show>
			</section>
		</Show>
	)
}

/** Mounted with each opening of the dialog. A new part starts at the place's position. */
function PartFields(props: { part?: SitePartRow; start: Coordinates; incomplete: boolean }) {
	const [position, setPosition] = createSignal(
		untrack(() => formatCoordinates(props.part ?? props.start)),
	)
	const [kind, setKind] = createSignal<'point' | SiteShape['kind']>(
		untrack(() => props.part?.shape?.kind ?? 'point'),
	)
	const [points, setPoints] = createSignal<Coordinates[]>(
		untrack(() => props.part?.shape?.points ?? []),
	)
	const [hazards, setHazards] = createSignal<string[]>(
		untrack(() => [...(props.part?.hazards ?? [])]),
	)
	const shape = createMemo((): SiteShape | undefined => {
		const k = kind()
		return k === 'point' ? undefined : { kind: k, points: points() }
	})
	return (
		<>
			<FormRow
				id="part-name"
				label={m.site_part_name()}
				hint={m.site_part_name_hint()}
				required
			>
				{(a) => (
					<Input
						{...a}
						name="name"
						maxLength={SITE_PART_NAME_MAX}
						value={props.part?.name ?? ''}
					/>
				)}
			</FormRow>
			<FormRow id="part-note" label={m.site_part_note()}>
				{(a) => (
					<Textarea
						{...a}
						name="note"
						rows={2}
						maxLength={SITE_PART_NOTE_MAX}
						value={props.part?.note ?? ''}
					/>
				)}
			</FormRow>
			<FormRow id="part-access" label={m.site_part_access()}>
				{(a) => (
					<Combobox
						id={a.id}
						name="access"
						emptyLabel={m.site_part_access_inherit()}
						defaultValue={props.part?.access ?? ''}
						options={SITE_PART_ACCESS.map((v) => ({
							value: v,
							label: siteAccessLabel(v),
						}))}
					/>
				)}
			</FormRow>
			<FormRow id="part-hazards" label={m.site_hazards()}>
				{(a) => (
					<MultiCombobox
						id={a.id}
						name="hazards"
						values={hazards()}
						options={SITE_HAZARDS.map((v) => ({
							value: v,
							label: siteHazardLabel(v),
						}))}
						onChange={setHazards}
					/>
				)}
			</FormRow>
			<div class="stack">
				<span id="part-kind" class="label-text">
					{m.site_shape_kind()}
				</span>
				<SegmentedControl
					labelledBy="part-kind"
					class="self-start"
					options={(['point', ...SITE_SHAPES] as const).map((k) => ({
						value: k,
						label: kindLabel(k),
					}))}
					value={kind()}
					onChange={setKind}
				/>
			</div>
			<Show
				when={shape()}
				fallback={
					<PositionField id="part-position" value={position()} onChange={setPosition} />
				}
			>
				{(s) => (
					<ShapeField
						id="part-shape"
						shape={s()}
						onChange={setPoints}
						start={parseCoordinates(position()) ?? props.start}
						showError={props.incomplete}
					/>
				)}
			</Show>
			{/* For the unsaved-changes check, which reads named fields. */}
			<input type="hidden" name="position" value={position()} />
			<input type="hidden" name="shape" value={shape() ? JSON.stringify(shape()) : ''} />
		</>
	)
}
