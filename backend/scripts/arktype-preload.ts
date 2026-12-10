// Preloaded by bunfig.toml for every `bun` run in backend/ (dev server, scripts): ArkType Types become the same standalone validators as in the bundle (scripts/build.ts), and a definition the build would refuse fails right away.
import { precompile } from '@ark/aot/bun'

Bun.plugin(precompile())
