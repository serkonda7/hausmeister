// "Previous" and "next" of a photo viewer.
import { m } from 'shared/src/paraglide/messages'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'

export function PhotoPager(props: { index: number; total: number; onGo: (index: number) => void }) {
	return (
		<div class="split">
			<Button
				variant="outline"
				size="icon"
				aria-label={m.attachments_previous()}
				disabled={props.index === 0}
				onClick={() => props.onGo(props.index - 1)}
			>
				<Icon name="chevron-left" size={16} />
			</Button>
			<Button
				variant="outline"
				size="icon"
				aria-label={m.attachments_next()}
				disabled={props.index >= props.total - 1}
				onClick={() => props.onGo(props.index + 1)}
			>
				<Icon name="chevron-right" size={16} />
			</Button>
		</div>
	)
}
