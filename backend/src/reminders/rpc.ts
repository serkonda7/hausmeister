import { procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { listUpcomingDates } from './upcoming'

export const remindersRpc = {
	upcoming: procedure({}, ({ ctx }) => listUpcomingDates(itemsDb(), ctx)),
}
