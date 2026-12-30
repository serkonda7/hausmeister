import { formatIsoDay, formatNumber } from 'shared/src/format'
import { ratingAuthor } from 'shared/src/item-types/display'
import {
	type FieldDefinition,
	type Rating,
	ratingsOf,
	validateFieldValue,
} from 'shared/src/item-types/fields'
import type { ItemDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, Show, untrack } from 'solid-js'
import { unwrap } from 'solid-js/store'
import { useItemWrite } from '~/components/items/use-item-write'
import { Button } from '~/components/ui/button'
import { DialogActions } from '~/components/ui/dialog-actions'
import { Modal } from '~/components/ui/modal'
import { rpc } from '~/lib/rpc'
import { RatingInput } from './field-input'

type Props = { field: FieldDefinition; detail: ItemDetail; userId: string }

function Score(props: { score: number }) {
	const filled = () => Math.round(props.score * 2) / 2
	return (
		<span class="row gap-1">
			<span class="rating-stars" aria-hidden="true">
				{'★'.repeat(Math.floor(filled()))}
				<Show when={filled() % 1}>
					<span class="rating-half">☆</span>
				</Show>
				{'☆'.repeat(5 - Math.ceil(filled()))}
			</span>
			<span>{formatNumber(props.score, 1)}/5</span>
		</span>
	)
}

export function ItemRating(props: Props) {
	const [open, setOpen] = createSignal(false)
	const ratings = createMemo(() => ratingsOf(props.detail.item.attributes[props.field.key]))
	const mine = () => ratings().find((r) => r.userId === props.userId)
	const others = createMemo(() => ratings().filter((r) => r.userId !== props.userId))
	const average = () => ratings().reduce((sum, r) => sum + r.score, 0) / (ratings().length || 1)
	const Entry = (p: { rating: Rating }) => (
		<div class="stack gap-1 list-row">
			<div class="row">
				<strong>
					{p.rating.userId === props.userId
						? m.field_rating_mine()
						: ratingAuthor(p.rating, {
								userName: (id) => props.detail.references.users[id],
							})}
				</strong>
				<Score score={p.rating.score} />
				<Show when={p.rating.date}>
					{(date) => (
						<time class="hint" datetime={date()}>
							{formatIsoDay(date())}
						</time>
					)}
				</Show>
			</div>
			<Show when={p.rating.comment}>
				<p class="pre-line">{p.rating.comment}</p>
			</Show>
		</div>
	)
	return (
		<dd class="stack gap-2 rating-list">
			<div class="row">
				<Show when={ratings().length}>
					<span class="hint">{m.field_rating_average()}</span>
					<Score score={average()} />
				</Show>
				<Show when={!props.field.hidden && props.detail.permissions.canEdit}>
					<Button variant="outline" size="sm" onClick={() => setOpen(true)}>
						{mine() ? m.field_rating_edit() : m.field_rating_add()}
					</Button>
				</Show>
			</div>
			<Show when={mine()}>{(rating) => <Entry rating={rating()} />}</Show>
			<Show when={others().length}>
				<details>
					<summary class="hint focus-ring">
						{m.field_rating_others({ count: others().length })}
					</summary>
					<For each={others()}>{(rating) => <Entry rating={rating} />}</For>
				</details>
			</Show>
			<Show when={open()}>
				<RatingDialog {...props} close={() => setOpen(false)} />
			</Show>
		</dd>
	)
}

function RatingDialog(props: Props & { close: () => void }) {
	const { write, busy } = useItemWrite()
	const { id, version, attributes } = untrack(() => structuredClone(unwrap(props.detail.item)))
	const key = props.field.key
	const [value, setValue] = createSignal<unknown>(attributes[key])
	const mine = (v: unknown) => ratingsOf(v).find((r) => r.userId === props.userId)
	const changed = () => JSON.stringify(mine(value())) !== JSON.stringify(mine(attributes[key]))
	const error = () => validateFieldValue(props.field, value())
	async function save(event: SubmitEvent) {
		event.preventDefault()
		if (busy() || error() || !changed()) return
		const result = await write(() =>
			rpc.items.update({ id, version, attributes: { ...attributes, [key]: value() } }),
		)
		if (result) props.close()
	}
	return (
		<Modal
			open
			onClose={props.close}
			title={props.field.label}
			footer={
				<DialogActions onCancel={props.close}>
					<Button
						type="submit"
						form="rate-item"
						disabled={busy() || !!error() || !changed()}
					>
						{mine(attributes[key]) && !mine(value())
							? m.field_rating_clear()
							: m.common_save()}
					</Button>
				</DialogActions>
			}
		>
			<form id="rate-item" class="inline-fields" onSubmit={save}>
				<fieldset class="stack attribute-field" aria-labelledby="rate-label">
					<span class="label-text" id="rate-label">
						{m.field_rating_mine()}
					</span>
					<div class="stack attribute-field-control">
						<RatingInput
							id="rate-score"
							value={value()}
							onChange={setValue}
							invalid={!!error()}
							disabled={busy()}
							onBlur={() => {}}
						/>
						<Show when={error()}>
							<p class="error-text">{error()}</p>
						</Show>
					</div>
				</fieldset>
			</form>
		</Modal>
	)
}
