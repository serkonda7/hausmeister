// The writes that answer a transfer, with their toasts. Apart from transfer.tsx, so that the start page doesn't load its form.
import { m } from 'shared/src/paraglide/messages'
import { useItemWrite } from '~/components/items/use-item-write'
import { rpc } from '~/lib/rpc'

export function useTransferSteps(transferId: () => string, itemName: () => string) {
	const { write, busy } = useItemWrite({ inbox: true })
	const ref = () => ({ transferId: transferId() })
	const moved = () => m.transfers_accepted_toast({ name: itemName() })
	return {
		busy,
		accept: () => write(() => rpc.transfers.accept(ref()), { success: moved() }),
		force: () => write(() => rpc.transfers.force(ref()), { success: moved() }),
		decline: () =>
			write(() => rpc.transfers.decline(ref()), { success: m.transfers_declined_toast() }),
		cancel: () =>
			write(() => rpc.transfers.cancel(ref()), { success: m.transfers_cancelled_toast() }),
	}
}
