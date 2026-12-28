import { type QueryClient, queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

/** Below `locations`: pins show the name of their location, so its changes reload them, too. */
const KEY = ['locations', 'map-pins']

/** All pins of the family (none without the map right). */
export const mapPinsQuery = () => queryOptions({ queryKey: KEY, queryFn: () => rpc.mapPins.list() })

export const invalidateMapPins = (qc: QueryClient) => qc.invalidateQueries({ queryKey: KEY })
