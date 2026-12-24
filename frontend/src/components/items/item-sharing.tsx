// "Teilen": an item's grants for users (manage only). The server
// caps users whose role can't edit items at `use` (GRANT_ABOVE_CEILING) and validates principals.
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { GRANT_LEVELS } from 'shared/src/items/constants'
import type { GrantRow, OwnerRef } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { levelLabel } from '~/lib/items/labels'
import { principalsQuery } from '~/lib/items/queries'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

type Level = (typeof GRANT_LEVELS)[number]
const CAPPED_LEVELS: readonly Level[] = ['view', 'use']

export function ItemSharing(props: {
	itemId: string
	itemName: string
	grants: GrantRow[]
	owner: OwnerRef
	meId: string
}) {
	const qc = useQueryClient()
	const principals = useQuery(() => principalsQuery())
	const [target, setTarget] = createSignal('')
	const [level, setLevel] = createSignal<Level>('view')
	useUnsavedChanges(() => !!target() || level() !== 'view')
	const [busy, setBusy] = createSignal(false)

	const refresh = () => qc.invalidateQueries({ queryKey: ['items'] })
	const isCapped = (id: string) =>
		principals.data?.users.find((u) => u.id === id)?.canOwn === false

	const candidates = createMemo(() => {
		const taken = new Set(props.grants.map((g) => g.principalId))
		return (principals.data?.users ?? [])
			.filter((u) => u.id !== props.meId && u.id !== props.owner.id && !taken.has(u.id))
			.map((u) => ({
				value: u.id,
				label: u.canOwn
					? u.displayName
					: m.item_share_person_role({ name: u.displayName, role: u.roleName }),
			}))
	})
	const levelsFor = (capped: boolean) => (capped ? CAPPED_LEVELS : GRANT_LEVELS)

	async function add(e: SubmitEvent) {
		e.preventDefault()
		const t = target()
		if (!t) return
		setBusy(true)
		const r = await runAction(
			() =>
				rpc.items.setGrant({
					itemId: props.itemId,
					principalId: t,
					level: level(),
				}),
			{ success: m.item_share_added() },
		)
		setBusy(false)
		if (r) {
			setTarget('')
			setLevel('view')
			await refresh()
		}
	}

	async function change(g: GrantRow, l: Level) {
		await runAction(
			() =>
				rpc.items.setGrant({
					itemId: props.itemId,
					principalId: g.principalId,
					level: l,
				}),
			{ success: m.item_share_changed() },
		)
		await refresh()
	}

	async function remove(g: GrantRow) {
		await runAction(
			() =>
				rpc.items.removeGrant({
					itemId: props.itemId,
					principalId: g.principalId,
				}),
			{ success: m.item_share_removed({ name: g.name }) },
		)
		await refresh()
	}

	return (
		<div class="stack gap-4">
			<Show when={props.grants.length} fallback={<p class="hint">{m.item_share_none()}</p>}>
				<ul class="stack" aria-label={m.item_share_list()}>
					<For each={props.grants}>
						{(g) => (
							<li class="cluster list-row">
								<span class="grow break">
									{g.name}
									<Show when={!g.canEdit && g.roleName}>
										<span class="fine-print"> · {g.roleName}</span>
									</Show>
								</span>
								<SegmentedControl
									ariaLabel={m.item_share_level_for({ name: g.name })}
									options={levelsFor(!g.canEdit).map((l) => ({
										value: l,
										label: levelLabel(l),
									}))}
									value={g.level}
									onChange={(l) => void change(g, l)}
								/>
								<Button
									variant="ghost"
									size="sm"
									aria-label={m.item_share_remove_for({ name: g.name })}
									onClick={() => void remove(g)}
								>
									{m.item_share_remove()}
								</Button>
							</li>
						)}
					</For>
				</ul>
			</Show>
			<form class="inline-form inline-form-2" onSubmit={add}>
				<div class="stack">
					<label for={`share-${props.itemId}-who`} class="label-text">
						{m.item_share_with()}
					</label>
					<Combobox
						id={`share-${props.itemId}-who`}
						value={target()}
						options={candidates()}
						placeholder={m.item_share_pick()}
						onChange={(t) => {
							setTarget(t)
							if (isCapped(t) && !CAPPED_LEVELS.includes(level())) setLevel('use')
						}}
						required
					/>
				</div>
				<div class="stack">
					<span id={`share-${props.itemId}-level`} class="label-text">
						{m.item_share_level()}
					</span>
					<SegmentedControl
						labelledBy={`share-${props.itemId}-level`}
						options={levelsFor(isCapped(target())).map((l) => ({
							value: l,
							label: levelLabel(l),
						}))}
						value={level()}
						onChange={setLevel}
					/>
				</div>
				<Button type="submit" disabled={busy() || !target()}>
					{m.item_share_add()}
				</Button>
			</form>
			<Show when={isCapped(target())}>
				<p class="hint">{m.items_error_grant_above_ceiling()}</p>
			</Show>
		</div>
	)
}
