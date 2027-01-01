import type { Tool } from '../tool'
import { hausmeisterTools } from './hausmeister'
import { spurnaseTools } from './spurnase'

/** Every tool, in the order clients list them. */
export const TOOLS: readonly Tool[] = [...hausmeisterTools, ...spurnaseTools]
