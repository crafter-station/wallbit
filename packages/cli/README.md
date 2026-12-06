# @crafter/wallbit-cli

Agent-first CLI for the [Wallbit public API](https://developer.wallbit.io). JSON output, and every write is a **dry run unless you pass `--yes`**.

> Unofficial, not affiliated with Wallbit. Trading involves risk.

```bash
npm i -g @crafter/wallbit-cli
export WALLBIT_API_KEY=...   # or put it in ./.env

wallbit balance checking
wallbit assets get SPY
wallbit buy SPY --amount 2 --type LIMIT --limit-price 730 --tif DAY        # dry run
wallbit buy SPY --amount 2 --type LIMIT --limit-price 730 --tif DAY --yes  # sends it
wallbit transactions --type TRADE
```

Commands: `balance checking|stocks`, `transactions`, `assets list|get`, `buy`, `sell`, `transfer`, `fees`, `rates`, `account-details`, `wallets`, `cards list|status`, `revoke-key`. Run `wallbit <command> --help` for options.

An agent skill describing safe usage ships in [`skills/SKILL.md`](./skills/SKILL.md).

## License

MIT
