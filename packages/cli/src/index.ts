import { existsSync } from "node:fs";
import {
	type TradeRequest,
	validateInternalOperation,
	validateTrade,
	WallbitClient,
	WallbitError,
	WallbitInputError,
} from "@crafter/wallbit";
import { Command, Option } from "commander";
import pc from "picocolors";

const VERSION = "0.1.0";

// Load ./.env when present, without overriding variables already set.
if (!process.env.WALLBIT_API_KEY && existsSync(".env")) {
	try {
		process.loadEnvFile(".env");
	} catch {
		// ignore malformed .env; the client reports a missing key clearly
	}
}

const client = () =>
	new WallbitClient({ userAgent: `crafter-wallbit-cli/${VERSION}` });

/** All command output is JSON on stdout, so agents can parse it. Notes go to stderr. */
function out(data: unknown) {
	process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
}
function note(message: string) {
	process.stderr.write(`${message}\n`);
}

function num(name: string) {
	return (raw: string) => {
		const n = Number(raw);
		if (!Number.isFinite(n))
			throw new WallbitInputError(`--${name} must be a number, got "${raw}"`);
		return n;
	};
}

/**
 * Writes are dry-run unless --yes is passed: the request is validated and printed,
 * but never sent. This is the single safety gate for agents and humans alike.
 */
async function write<T>(
	label: string,
	payload: unknown,
	yes: boolean,
	send: () => Promise<T>,
) {
	if (!yes) {
		out({ dry_run: true, action: label, payload });
		note(pc.yellow("Dry run: nothing was sent. Re-run with --yes to execute."));
		return;
	}
	out({ dry_run: false, action: label, payload, response: await send() });
}

const program = new Command()
	.name("wallbit")
	.description(
		"Agent-first CLI for the Wallbit public API. Output is JSON. Writes need --yes.",
	)
	.version(VERSION);

const balance = program.command("balance").description("Account balances");
balance
	.command("checking")
	.description("Checking (DEFAULT) account balance")
	.action(async () => {
		out(await client().balance.checking());
	});
balance
	.command("stocks")
	.description("Investment portfolio (USD row = investable cash)")
	.action(async () => out(await client().balance.stocks()));

program
	.command("transactions")
	.description("Transaction history")
	.option("--type <type>", "e.g. TRADE, DEPOSIT_LOCAL")
	.option("--status <status>", "e.g. COMPLETED")
	.option("--currency <code>", "e.g. USD")
	.option("--from-date <Y-m-d>")
	.option("--to-date <Y-m-d>")
	.option("--from-amount <n>", "minimum amount", num("from-amount"))
	.option("--to-amount <n>", "maximum amount", num("to-amount"))
	.option("--page <n>", "page number", num("page"))
	.addOption(new Option("--limit <n>", "page size").choices(["10", "20", "50"]))
	.option("--all", "fetch every page")
	.action(async (o) => {
		const query = {
			type: o.type,
			status: o.status,
			currency: o.currency,
			from_date: o.fromDate,
			to_date: o.toDate,
			from_amount: o.fromAmount,
			to_amount: o.toAmount,
			limit: o.limit ? (Number(o.limit) as 10 | 20 | 50) : undefined,
		};
		if (o.all) {
			const items = [];
			for await (const t of client().transactions.iterate(query)) items.push(t);
			return out({ data: items, count: items.length });
		}
		out(await client().transactions.list({ ...query, page: o.page }));
	});

const assets = program
	.command("assets")
	.description("Tradable stocks and ETFs");
assets
	.command("list")
	.option("--category <category>", "e.g. ETF, MOST_POPULAR, TECHNOLOGY")
	.option("--search <text>")
	.option("--page <n>", "page number", num("page"))
	.option("--limit <n>", "page size (max 50)", num("limit"))
	.action(async (o) => out(await client().assets.list(o)));
assets
	.command("get <symbol>")
	.description("Asset details and current price")
	.action(async (symbol: string) => out(await client().assets.get(symbol)));

function tradeCommand(direction: "BUY" | "SELL") {
	return program
		.command(`${direction.toLowerCase()} <symbol>`)
		.description(
			`${direction === "BUY" ? "Buy" : "Sell"} an asset (dry run unless --yes)`,
		)
		.option("--amount <usd>", "amount in USD", num("amount"))
		.option("--shares <n>", "number of shares", num("shares"))
		.addOption(
			new Option("--type <type>", "order type")
				.choices(["MARKET", "LIMIT", "STOP", "STOP_LIMIT"])
				.default("MARKET"),
		)
		.option(
			"--limit-price <price>",
			"for LIMIT and STOP_LIMIT",
			num("limit-price"),
		)
		.option(
			"--stop-price <price>",
			"for STOP and STOP_LIMIT",
			num("stop-price"),
		)
		.addOption(
			new Option("--tif <tif>", "time in force").choices(["DAY", "GTC"]),
		)
		.option("--yes", "actually send the order")
		.action(async (symbol: string, o) => {
			const order: TradeRequest = {
				symbol: symbol.toUpperCase(),
				direction,
				currency: "USD",
				order_type: o.type,
				...(o.amount !== undefined ? { amount: o.amount } : {}),
				...(o.shares !== undefined ? { shares: o.shares } : {}),
				...(o.limitPrice !== undefined ? { limit_price: o.limitPrice } : {}),
				...(o.stopPrice !== undefined ? { stop_price: o.stopPrice } : {}),
				...(o.tif !== undefined ? { time_in_force: o.tif } : {}),
			};
			validateTrade(order);
			await write(
				`trade.${direction.toLowerCase()}`,
				order,
				Boolean(o.yes),
				() => client().trades.create(order),
			);
		});
}
tradeCommand("BUY");
tradeCommand("SELL");

program
	.command("transfer")
	.description(
		"Move funds between checking (DEFAULT) and INVESTMENT (dry run unless --yes)",
	)
	.addOption(
		new Option("--from <account>")
			.choices(["DEFAULT", "INVESTMENT"])
			.makeOptionMandatory(),
	)
	.addOption(
		new Option("--to <account>")
			.choices(["DEFAULT", "INVESTMENT"])
			.makeOptionMandatory(),
	)
	.requiredOption("--amount <usd>", "amount (min 1)", num("amount"))
	.option("--yes", "actually move the funds")
	.action(async (o) => {
		const op = { currency: "USD", from: o.from, to: o.to, amount: o.amount };
		validateInternalOperation(op);
		await write("operations.internal", op, Boolean(o.yes), () =>
			client().operations.internal(op),
		);
	});

program
	.command("fees")
	.description("Trade fee configuration for your tier")
	.action(async () => out(await client().fees.get({ type: "TRADE" })));

program
	.command("rates <source> <dest>")
	.description("Exchange rate, e.g. `wallbit rates PEN USD`")
	.action(async (source: string, dest: string) =>
		out(
			await client().rates.get({
				source_currency: source.toUpperCase(),
				dest_currency: dest.toUpperCase(),
			}),
		),
	);

program
	.command("account-details")
	.description("Bank details for ACH/SEPA deposits")
	.addOption(new Option("--country <country>").choices(["US", "EU"]))
	.addOption(new Option("--currency <currency>").choices(["USD", "EUR"]))
	.action(async (o) => out(await client().accountDetails.get(o)));

program
	.command("wallets")
	.description("Crypto deposit addresses")
	.addOption(new Option("--currency <currency>").choices(["USDT", "USDC"]))
	.option("--network <network>", "ethereum, arbitrum, solana, polygon, tron")
	.action(async (o) => out(await client().wallets.list(o)));

const cards = program.command("cards").description("Cards");
cards.command("list").action(async () => out(await client().cards.list()));
cards
	.command("status <uuid> <status>")
	.description("Set card status to ACTIVE or SUSPENDED (dry run unless --yes)")
	.option("--yes", "actually change the status")
	.action(async (uuid: string, status: string, o) => {
		const s = status.toUpperCase();
		if (s !== "ACTIVE" && s !== "SUSPENDED")
			throw new WallbitInputError("status must be ACTIVE or SUSPENDED");
		await write("cards.status", { uuid, status: s }, Boolean(o.yes), () =>
			client().cards.updateStatus(uuid, { status: s }),
		);
	});

program
	.command("revoke-key")
	.description("PERMANENTLY revoke the API key in use (dry run unless --yes)")
	.option("--yes", "really revoke it")
	.action(async (o) => {
		await write("api-key.revoke", null, Boolean(o.yes), () =>
			client().apiKey.revoke(),
		);
	});

program.parseAsync().catch((err: unknown) => {
	if (err instanceof WallbitError) {
		out({ error: err.name, status: err.status, body: err.body });
	} else if (err instanceof Error) {
		out({ error: err.name, message: err.message });
	} else {
		out({ error: "Error", message: String(err) });
	}
	process.exitCode = 1;
});
