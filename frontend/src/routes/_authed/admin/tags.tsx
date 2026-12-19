import { DataTable, type DataTableColumn } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link, useBlocker } from '@tanstack/solid-router'
import { goToLogin, isSignedOutError } from 'shared/src/error-text'
import { TAG_NAME_MAX } from 'shared/src/items/constants'
import { itemsErrorText } from 'shared/src/items/errors'
import type { TagSummary } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, Show } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { ColorInput } from '~/components/ui/color-input'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Modal } from '~/components/ui/modal'
import { SearchBar } from '~/components/ui/search-bar'
import { showToast } from '~/components/ui/toast'
import { adminTagsQuery } from '~/lib/admin-queries'
import { guardSection } from '~/lib/admin-sections'
import { cn } from '~/lib/cn'
import { rpc } from '~/lib/rpc'
import { persistedTableWidths } from '~/lib/table-widths'

export const Route = createFileRoute('/_authed/admin/tags')({
	beforeLoad: ({ context }) => guardSection(context.user.role, '/admin/tags'),
	loader: ({ context }) => context.queryClient.ensureQueryData(adminTagsQuery()),
	head: () => ({ meta: [{ title: `${m.admin_nav_tags()} · ${m.app_name()}` }] }),
	component: TagsPage,
})

/** Like runAction, but maps the tag error codes to their German text. */
async function runItemsAction<T>(
	fn: () => Promise<T>,
	opts: { success?: string | ((r: T) => string) } = {},
): Promise<T | undefined> {
	try {
		const r = await fn()
		const text = typeof opts.success === 'function' ? opts.success(r) : opts.success
		if (text) showToast({ title: text, variant: 'success' })
		return r
	} catch (err) {
		if (isSignedOutError(err)) {
			goToLogin()
			return undefined
		}
		showToast({ title: itemsErrorText(err), variant: 'error' })
		return undefined
	}
}

type TagAction = 'edit' | 'merge' | 'delete'

function TagsPage() {
	const qc = useQueryClient()
	const tags = useQuery(() => adminTagsQuery())
	const [search, setSearch] = createSignal('')
	const rows = createMemo(() => {
		const query = search().trim().toLowerCase()
		const all = tags.data ?? []
		return query ? all.filter((tag) => tag.name.toLowerCase().includes(query)) : all
	})
	const [selection, setSelection] = createSignal<{ tag: TagSummary; action: TagAction }>()

	const columns: DataTableColumn<TagSummary>[] = [
		{
			key: 'name',
			label: m.admin_tags_name(),
			sortable: true,
			getValue: (tag) => (
				<div class="row">
					<span
						class={cn('swatch swatch-round', !tag.color && 'swatch-empty')}
						style={{
							'background-color': tag.color ?? 'transparent',
						}}
						aria-hidden="true"
					/>
					<Link to="/items" search={{ tag: [tag.id] }} class="tag-name focus-ring">
						{tag.name}
					</Link>
				</div>
			),
		},
		{
			key: 'count',
			label: m.labels_items(),
			ariaLabel: m.labels_items(),
			header: () => (
				<span class="admin-count-heading">
					<Icon name="box" size={17} />
					<span>{m.labels_items()}</span>
				</span>
			),
			sortable: true,
			class: 'admin-items',
			getValue: (tag) => {
				const itemsLabel = () =>
					m.admin_tags_show_items({ name: tag.name, count: tag.count })
				return (
					<Link
						to="/items"
						search={{ tag: [tag.id] }}
						class="focus-ring"
						aria-label={itemsLabel()}
						title={itemsLabel()}
					>
						{tag.count}
					</Link>
				)
			},
		},
	]
	return (
		<div class="stack gap-4">
			<header class="stack gap-1">
				<div class="row">
					<h1 class="page-title">{m.admin_nav_tags()}</h1>
					<span class="admin-total">{tags.data?.length ?? 0}</span>
				</div>
				<p class="hint">{m.admin_tags_intro()}</p>
			</header>
			<Show when={tags.data?.length} fallback={<p class="hint">{m.admin_tags_empty()}</p>}>
				<SearchBar
					class="full-width"
					value={search()}
					onInput={setSearch}
					ariaLabel={m.admin_tags_search()}
					placeholder={m.admin_tags_search()}
				/>
				<DataTable
					class="admin-table"
					{...persistedTableWidths('admin.tags')}
					rows={rows}
					columns={columns}
					getRowId={(tag) => tag.id}
					defaultSort={{ key: 'name', direction: 'asc' }}
					emptyContent={
						<p role="status" class="hint">
							{m.common_no_matches()}
						</p>
					}
					actionsLabel={m.item_actions()}
					rowActions={(tag) => (
						<TagActions
							tag={tag}
							canMerge={(tags.data?.length ?? 0) > 1}
							onAction={(action) => setSelection({ tag, action })}
						/>
					)}
				/>
			</Show>
			<Show when={selection()} keyed>
				{(selected) => (
					<TagDialog
						{...selected}
						allTags={tags.data ?? []}
						close={() => setSelection(undefined)}
						refresh={() => qc.invalidateQueries({ queryKey: ['admin'] })}
					/>
				)}
			</Show>
		</div>
	)
}

function TagActions(props: {
	tag: TagSummary
	canMerge: boolean
	onAction: (action: TagAction) => void
}) {
	const tag = props.tag
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				variant="ghost"
				size="icon"
				aria-label={m.admin_tags_actions({ name: tag.name })}
				title={m.item_actions()}
			>
				<Icon name="dots-vertical" />
			</DropdownMenuTrigger>
			<DropdownMenuContent>
				<DropdownMenuItem onSelect={() => props.onAction('edit')}>
					{m.admin_tags_edit()}
				</DropdownMenuItem>
				<DropdownMenuItem
					disabled={!props.canMerge}
					onSelect={() => props.onAction('merge')}
				>
					{m.admin_tags_merge()}
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuItem class="danger" onSelect={() => props.onAction('delete')}>
					{m.admin_tags_delete()}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	)
}

function TagDialog(props: {
	tag: TagSummary
	action: TagAction
	allTags: TagSummary[]
	close: () => void
	refresh: () => Promise<void>
}) {
	const [target, setTarget] = createSignal('')
	const tag = props.tag
	const targets = () => props.allTags.filter((t) => t.id !== tag.id)

	const [name, setName] = createSignal(tag.name)
	const [color, setColor] = createSignal(tag.color ?? '#2563eb')
	const [noColor, setNoColor] = createSignal(tag.color === null)

	const [discardOpen, setDiscardOpen] = createSignal(false)
	const [saving, setSaving] = createSignal(false)
	const selectedColor = () => (noColor() ? null : color())
	const dirty = () => name() !== tag.name || selectedColor() !== tag.color
	useBlocker({
		shouldBlockFn: () => dirty() && !window.confirm(m.item_leave_confirm()),
		enableBeforeUnload: dirty,
	})
	function requestClose() {
		if (saving()) return
		if (dirty()) setDiscardOpen(true)
		else props.close()
	}

	async function onEdit(e: SubmitEvent) {
		e.preventDefault()
		if (!dirty() || saving()) return
		setSaving(true)
		const r = await runItemsAction(
			() => rpc.tags.update({ id: tag.id, name: name(), color: selectedColor() }),
			{
				success: m.admin_tags_saved(),
			},
		)
		setSaving(false)
		if (r) {
			props.close()
			await props.refresh()
		}
	}

	async function onMerge() {
		const targetId = target()
		if (!targetId) return
		const r = await runItemsAction(() => rpc.tags.merge({ sourceId: tag.id, targetId }), {
			success: (res) => m.admin_tags_merged({ count: res.items }),
		})
		if (r) {
			props.close()
			await props.refresh()
		}
	}

	return (
		<>
			<ConfirmDialog
				open={props.action === 'delete'}
				onClose={props.close}
				label={m.admin_tags_delete()}
				destructive
				question={m.admin_tags_delete_confirm({ name: tag.name, count: tag.count })}
				onConfirm={async () => {
					await runItemsAction(() => rpc.tags.delete({ id: tag.id }), {
						success: (res) => m.admin_tags_deleted({ count: res.items }),
					})
					await props.refresh()
				}}
			/>
			<Modal
				open={props.action === 'edit'}
				onClose={requestClose}
				title={m.admin_tags_edit_title()}
				footer={
					<DialogActions onCancel={requestClose}>
						<Button type="submit" form="tag-edit" disabled={!dirty() || saving()}>
							{m.common_save()}
						</Button>
					</DialogActions>
				}
			>
				<form id="tag-edit" class="inline-fields stack gap-4" onSubmit={onEdit}>
					<div class="stack">
						<Label class="label-text" for="tag-name">
							{m.admin_tags_name()}
						</Label>
						<Input
							id="tag-name"
							name="name"
							value={name()}
							onInput={(e) => setName(e.currentTarget.value)}
							disabled={saving()}
							maxLength={TAG_NAME_MAX}
							required
						/>
					</div>
					<div class="stack">
						<span class="label-text">{m.admin_tags_color()}</span>
						<div class="cluster">
							<ColorInput
								value={color()}
								onInput={setColor}
								disabled={saving() || noColor()}
								ariaLabel={m.admin_tags_color()}
							/>
							<Checkbox
								label={m.admin_tags_color_none()}
								checked={noColor()}
								disabled={saving()}
								onChange={setNoColor}
							/>
						</div>
					</div>
				</form>
			</Modal>
			<ConfirmDialog
				open={discardOpen()}
				onClose={() => setDiscardOpen(false)}
				label={m.common_discard_changes()}
				question={m.common_discard_confirm()}
				destructive
				onConfirm={props.close}
			/>
			<Modal
				open={props.action === 'merge'}
				onClose={props.close}
				title={m.admin_tags_merge_title({ name: tag.name })}
				footer={
					<DialogActions onCancel={props.close}>
						<Button disabled={!target()} onClick={onMerge}>
							{m.admin_tags_merge()}
						</Button>
					</DialogActions>
				}
			>
				<p class="hint">{m.admin_tags_merge_explain({ name: tag.name })}</p>
				<div class="stack">
					<Label for={`merge-target-${tag.id}`}>{m.admin_tags_merge_target()}</Label>
					<Combobox
						id={`merge-target-${tag.id}`}
						value={target()}
						options={targets().map((t) => ({ value: t.id, label: t.name }))}
						placeholder={m.admin_tags_merge_placeholder()}
						onChange={setTarget}
					/>
				</div>
			</Modal>
		</>
	)
}
