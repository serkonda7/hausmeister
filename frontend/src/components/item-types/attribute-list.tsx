// Item attributes and rating actions, with legacy values under "Alte Felder".
// Highlight upcoming and past dates with reminders enabled.

import { isoDayInBerlin } from 'shared/src/format'
import {
	attributeHref,
	type DisplayEntry,
	formatAttributeValue,
	formatUnknown,
	splitAttributes,
} from 'shared/src/item-types/display'
import { type FieldDefinition, isMultiple } from 'shared/src/item-types/fields'
import type { ItemDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { reminderState } from 'shared/src/reminders'
import { For, Show } from 'solid-js'
import { Icon } from '~/components/ui/icons'
import { Pill } from '~/components/ui/pill'
import { ItemRating } from './item-rating'

const HIDDEN_MARK = '\u0000hidden:'

export function AttributeList(props: { detail: ItemDetail; userId: string }) {
	const resolvers = () => ({
		userName: (id: string) => props.detail.references.users[id],
		itemName: (id: string) =>
			id.startsWith(HIDDEN_MARK) ? undefined : props.detail.references.items[id],
	})
	// Placeholders for references the server left out; they resolve to no name.
	const shown = () => {
		const hidden = props.detail.hiddenReferences
		const out = { ...props.detail.item.attributes }
		for (const f of props.detail.type.effectiveFields) {
			if (f.kind === 'rating' && !f.hidden && props.detail.permissions.canEdit)
				out[f.key] ??= []
			const n = hidden[f.key]
			if (f.kind !== 'item' || !n) continue
			const marks = Array.from({ length: n }, (_, i) => `${HIDDEN_MARK}${i}`)
			const cur = out[f.key]
			out[f.key] = Array.isArray(cur) ? [...cur, ...marks] : isMultiple(f) ? marks : marks[0]
		}
		return out
	}
	const parts = () => splitAttributes(props.detail.type.effectiveFields, shown())
	const text = (e: { field?: FieldDefinition; value: unknown }) =>
		e.field ? formatAttributeValue(e.field, e.value, resolvers()) : formatUnknown(e.value)
	const reminder = (e: { field?: FieldDefinition; value: unknown }) => {
		const f = e.field
		if (f?.kind !== 'date' || !f.reminder || f.hidden) return null
		const st = reminderState(e.value, isoDayInBerlin())
		if (!st || st.state === 'active') return null
		if (st.state === 'expired') return { text: m.reminder_expired(), urgent: false }
		return {
			text:
				st.daysLeft === 0
					? m.reminder_due_today()
					: st.daysLeft === 1
						? m.reminder_due_tomorrow()
						: m.reminder_due_in({ count: st.daysLeft }),
			urgent: true,
		}
	}

	const Entries = (p: { entries: DisplayEntry[] }) => (
		<dl class="pairs">
			<For each={p.entries}>
				{(e: DisplayEntry) => (
					<>
						<dt class="hint">{e.label}</dt>
						<Show
							when={e.field?.kind === 'rating'}
							fallback={
								<dd class="row pre-line">
									<Show when={attributeHref(e.field, e.value)} fallback={text(e)}>
										{(href) => (
											<a
												class="link-underlined"
												href={href()}
												rel="noopener noreferrer"
												target="_blank"
											>
												{text(e)}
												<Show when={e.field?.kind === 'isbn'}>
													{' '}
													<Icon
														name="external-link"
														size={14}
														class="icon-inline"
													/>
												</Show>
											</a>
										)}
									</Show>
									<Show when={reminder(e)}>
										{(w) => (
											<Pill variant={w().urgent ? 'accent' : 'neutral'}>
												{w().text}
											</Pill>
										)}
									</Show>
								</dd>
							}
						>
							<ItemRating
								field={e.field!}
								detail={props.detail}
								userId={props.userId}
							/>
						</Show>
					</>
				)}
			</For>
		</dl>
	)

	return (
		<div class="stack gap-4">
			<Show when={parts().active.length} fallback={<p class="hint">{m.field_none()}</p>}>
				<Entries entries={parts().active} />
			</Show>
			<Show when={parts().legacy.length}>
				<section class="dashed-box" aria-labelledby="legacy-heading">
					<h3 id="legacy-heading" class="subheading">
						{m.field_legacy()}
					</h3>
					<p class="hint">{m.field_legacy_hint()}</p>
					<Entries entries={parts().legacy} />
				</section>
			</Show>
		</div>
	)
}
