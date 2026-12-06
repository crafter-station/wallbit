---
name: wallbit-cli
description: Query and operate a Wallbit account (US neobank) with the `wallbit` CLI — balances, transactions, assets and prices, buy/sell orders, transfers between checking and investment. Use when the user asks about their Wallbit balance, portfolio, transactions, a stock/ETF price on Wallbit, or wants to place a Wallbit trade.
---

# wallbit CLI

All output is JSON on stdout. Errors are JSON `{ "error", "status", "body" }` with exit code 1.
Auth: `WALLBIT_API_KEY` env var (or `./.env`). Never print or log the key.

## Read (safe)
- `wallbit balance checking` — checking (DEFAULT) cash.
- `wallbit balance stocks` — positions; the `USD` row is investable cash in INVESTMENT.
- `wallbit transactions [--type TRADE] [--status COMPLETED] [--limit 10|20|50] [--all]`
- `wallbit assets get SPY` — details + current `price`.
- `wallbit assets list --category ETF --search s&p --limit 50`
- `wallbit fees`, `wallbit rates PEN USD`, `wallbit account-details`, `wallbit wallets`

## Write (dry run unless `--yes`)
- `wallbit buy SPY --amount 2 --type LIMIT --limit-price 730 --tif DAY`
- `wallbit sell SPY --shares 0.0027 --type MARKET`
- `wallbit transfer --from DEFAULT --to INVESTMENT --amount 5`

Rules for agents:
1. Always run the command WITHOUT `--yes` first and show the user the dry-run payload.
2. Add `--yes` only after the user explicitly confirms that exact order.
3. Exactly one of `--amount` (USD) or `--shares`. LIMIT needs `--limit-price` and `--tif`; STOP needs `--stop-price`.
4. Trades spend INVESTMENT cash; move funds with `transfer` first if `balance stocks` has no USD.
5. The trade response has no order id and there is no cancel endpoint. Confirm fills with `wallbit transactions --type TRADE`. Prefer `--tif DAY` over `GTC` (a GTC order cannot be cancelled via the API).
6. Orders placed outside US market hours stay pending until the open.
7. `revoke-key --yes` permanently destroys the API key. Never run it unless the user asks for exactly that.
