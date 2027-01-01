// Spürnase: sites, map pins and the bibliography.
import type { Tool } from '../tool'
import { bibliographyTools } from './bibliography'
import { mapPinTools } from './map-pins'
import { siteTools } from './sites'

export const spurnaseTools: Tool[] = [...siteTools, ...bibliographyTools, ...mapPinTools]
