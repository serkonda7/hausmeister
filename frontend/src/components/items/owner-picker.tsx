// Owner choice for the item form and the "change owner" action. Users may
// pick themselves or the household. Admins can pick anyone whose role allows
// owning items (the server checks again: OWNER_NOT_ALLOWED).
import { useQuery } from '@tanstack/solid-query'
import type { SessionUser } from 'backend/src/auth/rpc'
import type { OwnerKind } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo } from 'solid-js'
import { Combobox } from '~/components/ui/combobox'
import { principalsQuery } from '~/lib/items/queries'
import { steadyData } from '~/lib/steady-data'

export type OwnerValue = { ownerKind: OwnerKind; ownerId: string | null }

const ownerValueToken = (v: OwnerValue) =>
	v.ownerKind === 'household' ? 'household' : `${v.ownerKind}:${v.ownerId}`

function tokenToOwner(t: string): OwnerValue {
	if (t.startsWith('user:')) return { ownerKind: 'user', ownerId: t.slice(5) }
	return { ownerKind: 'household', ownerId: null }
}

export function OwnerSelect(props: {
	id: string
	user: SessionUser
	value: OwnerValue
	onChange: (v: OwnerValue) => void
	/** Name of the current owner, kept selectable even if no longer offered. */
	currentName?: string
	describedBy?: string
	disabled?: boolean
}) {
	const q = useQuery(() => principalsQuery())
	const principals = steadyData(q)
	const options = createMemo(() => {
		const isAdmin = props.user.admin
		const out: { token: string; label: string }[] = [
			{ token: 'household', label: m.items_owner_household() },
		]
		const users = (principals()?.users ?? []).filter(
			(u) => u.canOwn && (isAdmin || u.id === props.user.id),
		)
		if (!users.some((u) => u.id === props.user.id))
			users.unshift({
				id: props.user.id,
				displayName: props.user.displayName,
				roleName: '',
				canOwn: true,
			})
		for (const u of users)
			out.push({
				token: `user:${u.id}`,
				label:
					u.id === props.user.id
						? m.item_owner_me({ name: u.displayName })
						: u.displayName,
			})
		const cur = ownerValueToken(props.value)
		if (!out.some((o) => o.token === cur))
			out.push({ token: cur, label: props.currentName ?? m.items_owner_unknown() })
		return out
	})
	return (
		<Combobox
			id={props.id}
			value={ownerValueToken(props.value)}
			options={options().map((o) => ({ value: o.token, label: o.label }))}
			describedBy={props.describedBy}
			disabled={props.disabled}
			onChange={(t) => t && props.onChange(tokenToOwner(t))}
		/>
	)
}
