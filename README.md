# wallbit

Unofficial TypeScript tooling for the [Wallbit public API](https://developer.wallbit.io).

| Package | Description |
|---|---|
| [`@crafter/wallbit`](./packages/sdk) | Typed SDK generated from Wallbit's OpenAPI spec |
| [`@crafter/wallbit-cli`](./packages/cli) | Agent-first CLI (`wallbit`), JSON output, dry-run by default |

> Not affiliated with Wallbit. Trading involves risk.

## Development

```bash
bun install
bun run generate   # regenerate types from docs/openapi.json
bun run build
bun test
bun run typecheck
bun run check      # biome
```

`docs/openapi.json` is Wallbit's published spec (https://developer.wallbit.io/docs/api-reference/openapi.json).

## Releasing

Bump `version` in `packages/sdk/package.json` or `packages/cli/package.json` and push to `main`. The release workflow publishes changed packages to npm via trusted publishing (OIDC) and creates a GitHub release.
