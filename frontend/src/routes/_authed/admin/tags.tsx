import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import { goToLogin, isSignedOutError } from 'shared/src/error-text'
import { TAG_NAME_MAX } from 'shared/src/items/constants'
import { itemsErrorText } from 'shared/src/items/errors'
import type { TagSummary } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, Show } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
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
import { showToast } from '~/components/ui/toast'
import { adminTagsQuery } from '~/lib/admin-queries'
import { guardSection } from '~/lib/admin-sections'
import { cn } from '~/lib/cn'
import { rpc } from '~/lib/rpc'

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

// The server accepts #RRGGBB or null; this palette only drives the choices.
const PALETTE = [
	{ value: '#e11d48', label: m.admin_tags_color_red },
	{ value: '#ea580c', label: m.admin_tags_color_orange },
	{ value: '#ca8a04', label: m.admin_tags_color_yellow },
	{ value: '#16a34a', label: m.admin_tags_color_green },
	{ value: '#0d9488', label: m.admin_tags_color_teal },
	{ value: '#2563eb', label: m.admin_tags_color_blue },
	{ value: '#9333ea', label: m.admin_tags_color_purple },
	{ value: '#db2777', label: m.admin_tags_color_pink },
] as const

type TagAction = 'rename' | 'color' | 'merge' | 'delete'

function TagsPage() {
	const qc = useQueryClient()
	const tags = useQuery(() => adminTagsQuery())
	const [selection, setSelection] = createSignal<{ tag: TagSummary; action: TagAction }>()

	return (
		<div class="stack gap-4">
			<header class="page-header">
				<h1 class="page-title">{m.admin_nav_tags()}</h1>
			</header>
			<Show
				when={(tags.data ?? []).length > 0}
				fallback={<p class="hint">{m.admin_tags_empty()}</p>}
			>
				<table class="admin-table">
					<thead class="hint">
						<tr>
							<th scope="col">{m.admin_tags_name()}</th>
							<th scope="col" title={m.labels_items()}>
								<Icon name="box" size={18} />
								<span>{m.labels_items()}</span>
							</th>
							<th scope="col">
								<span class="sr-only">{m.item_actions()}</span>
							</th>
						</tr>
					</thead>
					<tbody>
						<For each={tags.data}>
							{(tag) => (
								<TagRow
									tag={tag}
									canMerge={(tags.data?.length ?? 0) > 1}
									onAction={(action) => setSelection({ tag, action })}
								/>
							)}
						</For>
					</tbody>
				</table>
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

function TagRow(props: {
	tag: TagSummary
	canMerge: boolean
	onAction: (action: TagAction) => void
}) {
	const tag = props.tag
	const itemsLabel = () => m.admin_tags_show_items({ name: tag.name, count: tag.count })
	return (
		<tr>
			<th scope="row">
				<div class="row">
					<span
						class={cn('swatch swatch-round', !tag.color && 'swatch-empty')}
						style={{
							'background-color': tag.color ?? 'transparent',
						}}
						aria-hidden="true"
					/>
					<span class="tag-name">{tag.name}</span>
				</div>
			</th>
			<td class="admin-items">
				<Link
					to="/items"
					search={{ tag: [tag.id] }}
					class="link focus-ring"
					aria-label={itemsLabel()}
					title={itemsLabel()}
				>
					{tag.count}
				</Link>
			</td>
			<td>
				<DropdownMenu>
					<DropdownMenuTrigger
						variant="ghost"
						size="icon"
						aria-label={m.admin_tags_actions({
							name: tag.name,
						})}
						title={m.item_actions()}
					>
						<Icon name="dots-vertical" />
					</DropdownMenuTrigger>
					<DropdownMenuContent>
						<DropdownMenuItem onSelect={() => props.onAction('rename')}>
							{m.admin_tags_rename()}
						</DropdownMenuItem>
						<DropdownMenuItem onSelect={() => props.onAction('color')}>
							{m.admin_tags_recolor()}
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
			</td>
		</tr>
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

	async function onRename(e: SubmitEvent) {
		e.preventDefault()
		const name = String(new FormData(e.currentTarget as HTMLFormElement).get('name') ?? '')
		const r = await runItemsAction(() => rpc.tags.rename({ id: tag.id, name }), {
			success: m.admin_tags_renamed(),
		})
		if (r) {
			props.close()
			await props.refresh()
		}
	}

	async function onRecolor(color: string | null) {
		const r = await runItemsAction(() => rpc.tags.recolor({ id: tag.id, color }), {
			success: m.admin_tags_recolored(),
		})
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
				open={props.action === 'rename'}
				onClose={props.close}
				title={m.admin_tags_rename()}
			>
				<form class="cluster" onSubmit={onRename}>
					<Input
						name="name"
						value={tag.name}
						aria-label={m.admin_tags_name()}
						maxLength={TAG_NAME_MAX}
						class="grow"
						required
					/>
					<Button type="submit">{m.common_save()}</Button>
					<Button variant="outline" onClick={props.close}>
						{m.common_cancel()}
					</Button>
				</form>
			</Modal>
			<Modal
				open={props.action === 'color'}
				onClose={props.close}
				title={m.admin_tags_recolor()}
			>
				<div class="cluster">
					<For each={PALETTE}>
						{(c) => (
							<Button
								variant="outline"
								size="icon"
								class="color-choice"
								style={{ 'background-color': c.value }}
								aria-label={c.label()}
								title={c.label()}
								aria-pressed={tag.color === c.value}
								onClick={() => onRecolor(c.value)}
							/>
						)}
					</For>
					<Button
						variant="outline"
						aria-label={m.admin_tags_color_none()}
						onClick={() => onRecolor(null)}
					>
						{m.admin_tags_color_none()}
					</Button>
				</div>
			</Modal>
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
				<p class="hint">{m.admin_tags_merge_explain()}</p>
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
