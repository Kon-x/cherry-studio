# @cherrystudio/provider-registry

Bundled AI provider and model catalog for Cherry Studio: static JSON data files plus TypeScript schemas for reading them.

> **Internal package — not published to npm.** It's `private` and consumed only inside this monorepo (the app resolves it to `src/` directly; the main process reads `data/*.json` from the bundled resources). The imports below are for in-repo consumers via the workspace, not an external install.

> **Contributing?** The `data/*.json` files are **generated** — never hand-edit them. Edit `src/creators/` / `src/providers/` and run `pnpm generate`. See [CLAUDE.md](CLAUDE.md) and [docs/architecture.md](docs/architecture.md).

For stable fork synchronization, set `CATALOG_SNAPSHOT` to a directory containing the three catalog JSON files
from the upstream release tag and run `pnpm generate`. This preserves released model metadata while filtering
providers removed from `src/providers`, without importing later online catalog changes.

## Data Files

```
data/
  models.json            # Base model catalog (capabilities, limits, pricing)
  providers.json         # Provider configurations (endpoints, API features)
  provider-models.json   # Per-provider model overrides
```

## Usage

```typescript
import {
  readModelRegistry,
  readProviderRegistry,
  readProviderModelRegistry
} from '@cherrystudio/provider-registry/node'

const models = readModelRegistry('/path/to/models.json')
const providers = readProviderRegistry('/path/to/providers.json')
const overrides = readProviderModelRegistry('/path/to/provider-models.json')
```

The Node loader reads lazily, shares the portable lookup indexes, and releases cached
data after its idle timeout. `readModelRegistry`, `readProviderRegistry`, and
`readProviderModelRegistry` remain available for one-shot reads. When the loader
receives in-memory `fallbacks`, it retries a failed file on the first access after
`idleTtlMs`. The optional `onFallback` and `onDiskLoad` hooks report fallback
attempts and successful reads from disk, respectively.

## Compatibility and platform boundaries

- Package versions describe the public JavaScript/TypeScript API.
- `REGISTRY_SCHEMA_VERSION` describes the remote JSON publication lane.
- `REGISTRY_MIN_APP_VERSION` is the Desktop semantic floor for that lane, not a
  Mobile application version or proof that another runtime supports every field.
- `CatalogManifestSchema` and file/schema constants are available from the core.
  The existing Desktop `isCatalogManifestCompatible(manifest, appVersion)` policy
  remains in `/node`; Mobile owns download admission and old-cache restoration.
- The root and data entries support ESM, CommonJS and React Native export conditions.
  They contain no Node filesystem or Electron imports. Actual Expo/device acceptance
  remains part of a consuming application's integration checks.

## Development

```typescript
import type {
  ProtoModelConfig,
  ProtoProviderConfig,
  ProtoProviderModelOverride,
  EndpointType,
  ModelCapability,
  Modality
} from '@cherrystudio/provider-registry'
```

## Build

```bash
pnpm build
```

## Remote catalog compatibility

Before publishing into `x-files/provider-registry/vN/`, the three generated files are validated by
the frozen `compat/vN-validator.mjs`. When an emitted catalog becomes incompatible, increment
`REGISTRY_SCHEMA_VERSION` by one and create the new immutable baseline with:

```bash
pnpm --filter @cherrystudio/provider-registry compat:baseline
```

Run `pnpm --filter @cherrystudio/provider-registry compat:check` to verify the current catalog.
Runtime-semantic additions that older applications cannot execute must also raise
`REGISTRY_MIN_APP_VERSION`; Zod compatibility only protects the JSON shape.
