# @crafter/wallbit

Unofficial, typed TypeScript SDK for the [Wallbit public API](https://developer.wallbit.io). Types are generated from Wallbit's published OpenAPI spec.

> Not affiliated with Wallbit. Trading involves risk; you are responsible for every order you send.

```bash
npm i @crafter/wallbit
```

```ts
import { WallbitClient, WallbitValidationError } from "@crafter/wallbit";

const wallbit = new WallbitClient(); // reads WALLBIT_API_KEY

const { data: cash } = await wallbit.balance.checking();
const { data: spy } = await wallbit.assets.get("SPY");

// Validated locally before sending: amount XOR shares, LIMIT needs limit_price + time_in_force, ...
await wallbit.trades.create({
  symbol: "SPY",
  direction: "BUY",
  currency: "USD",
  order_type: "LIMIT",
  amount: 2,
  limit_price: 730,
  time_in_force: "DAY",
});

for await (const tx of wallbit.transactions.iterate({ type: "TRADE" })) {
  console.log(tx.uuid, tx.status);
}
```

## Resources

| Method | Endpoint |
|---|---|
| `balance.checking()` / `balance.stocks()` | `GET /balance/checking`, `/balance/stocks` |
| `transactions.list(query)` / `transactions.iterate(query)` | `GET /transactions` |
| `trades.create(order)` | `POST /trades` |
| `fees.get()` | `POST /fees` |
| `assets.list(query)` / `assets.get(symbol)` | `GET /assets`, `/assets/{symbol}` |
| `operations.internal({ currency, from, to, amount })` | `POST /operations/internal` |
| `accountDetails.get()`, `wallets.list()`, `rates.get()` | `GET /account-details`, `/wallets`, `/rates` |
| `cards.list()`, `cards.updateStatus()` | `GET /cards`, `PATCH /cards/{uuid}/status` |
| `apiKey.revoke()` | `DELETE /api-key` (irreversible) |

Responses are returned exactly as the API sends them (most wrap results in `data`).

## Behavior

- **Errors** are typed: `WallbitAuthenticationError` (401), `WallbitPermissionError` (403), `WallbitNotFoundError` (404), `WallbitPreconditionError` (412, KYC/blocked), `WallbitValidationError` (422, `.errors`), `WallbitRateLimitError` (429), `WallbitBadRequestError` (400, e.g. insufficient funds), `WallbitInputError` (local validation, nothing sent).
- **Retries**: only HTTP 429, honoring `Retry-After` / `retry_after`, up to `maxRetries` (default 3). Network errors and 5xx are never retried, so an order is never sent twice.
- **No order id / cancel**: the API returns no order id and has no cancel endpoint; follow fills via `transactions.list({ type: "TRADE" })`.

Options: `apiKey`, `baseUrl`, `maxRetries`, `timeoutMs`, `fetch`, `userAgent`.

## License

MIT
