import { describe, expect, test } from "bun:test";
import {
	WallbitClient,
	WallbitInputError,
	WallbitPermissionError,
	WallbitRateLimitError,
	WallbitValidationError,
} from "../src/index.ts";

type Call = { url: string; init: RequestInit };

function mockFetch(
	responses: Array<{
		status: number;
		body?: unknown;
		headers?: Record<string, string>;
	}>,
) {
	const calls: Call[] = [];
	const fn = (async (url: URL | string, init: RequestInit = {}) => {
		calls.push({ url: String(url), init });
		const r = responses.shift();
		if (!r) throw new Error("unexpected request");
		return new Response(r.body === undefined ? "" : JSON.stringify(r.body), {
			status: r.status,
			headers: r.headers,
		});
	}) as typeof fetch;
	return { fn, calls };
}

const client = (fetch: typeof globalThis.fetch, sleeps: number[] = []) =>
	new WallbitClient({
		apiKey: "test-key",
		fetch,
		sleep: async (ms) => {
			sleeps.push(ms);
		},
	});

describe("requests", () => {
	test("sends auth, user agent and returns body", async () => {
		const { fn, calls } = mockFetch([
			{ status: 200, body: { data: [{ currency: "USD", balance: 8.47 }] } },
		]);
		const res = await client(fn).balance.checking();
		expect(res.data?.[0]?.balance).toBe(8.47);
		expect(calls[0]?.url).toBe(
			"https://api.wallbit.io/api/public/v1/balance/checking",
		);
		const headers = calls[0]?.init.headers as Record<string, string>;
		expect(headers["X-API-Key"]).toBe("test-key");
		expect(headers["User-Agent"]).toStartWith("crafter-wallbit-sdk/");
	});

	test("serializes query params and skips undefined", async () => {
		const { fn, calls } = mockFetch([
			{
				status: 200,
				body: { data: { data: [], pages: 1, current_page: 1, count: 0 } },
			},
		]);
		await client(fn).transactions.list({
			type: "TRADE",
			limit: 50,
			status: undefined,
		});
		expect(calls[0]?.url).toBe(
			"https://api.wallbit.io/api/public/v1/transactions?type=TRADE&limit=50",
		);
	});

	test("iterates all transaction pages", async () => {
		const { fn } = mockFetch([
			{
				status: 200,
				body: {
					data: {
						data: [{ uuid: "a" }, { uuid: "b" }],
						pages: 2,
						current_page: 1,
						count: 3,
					},
				},
			},
			{
				status: 200,
				body: {
					data: { data: [{ uuid: "c" }], pages: 2, current_page: 2, count: 3 },
				},
			},
		]);
		const ids: string[] = [];
		for await (const t of client(fn).transactions.iterate({ limit: 10 }))
			ids.push(t.uuid as string);
		expect(ids).toEqual(["a", "b", "c"]);
	});

	test("requires an API key", () => {
		const prev = process.env.WALLBIT_API_KEY;
		delete process.env.WALLBIT_API_KEY;
		expect(() => new WallbitClient()).toThrow(WallbitInputError);
		if (prev !== undefined) process.env.WALLBIT_API_KEY = prev;
	});
});

describe("errors and retries", () => {
	test("retries 429 honoring Retry-After, then succeeds", async () => {
		const sleeps: number[] = [];
		const { fn, calls } = mockFetch([
			{
				status: 429,
				body: { message: "Too many requests" },
				headers: { "Retry-After": "2" },
			},
			{ status: 200, body: { data: [] } },
		]);
		await client(fn, sleeps).balance.stocks();
		expect(calls).toHaveLength(2);
		expect(sleeps).toEqual([2000]);
	});

	test("uses body retry_after when header is missing, and gives up after maxRetries", async () => {
		const sleeps: number[] = [];
		const r = { status: 429, body: { retry_after: 1 } };
		const { fn } = mockFetch([r, r, r, r]);
		await expect(client(fn, sleeps).balance.stocks()).rejects.toBeInstanceOf(
			WallbitRateLimitError,
		);
		expect(sleeps).toEqual([1000, 1000, 1000]);
	});

	test("maps 403 and 422 to typed errors", async () => {
		const { fn } = mockFetch([
			{
				status: 403,
				body: {
					message: "Insufficient permissions. Required permission: trade",
				},
			},
			{
				status: 422,
				body: {
					message: "The given data was invalid.",
					errors: { amount: ["required"] },
				},
			},
		]);
		const c = client(fn);
		await expect(c.balance.checking()).rejects.toBeInstanceOf(
			WallbitPermissionError,
		);
		const err = await c.balance.checking().catch((e) => e);
		expect(err).toBeInstanceOf(WallbitValidationError);
		expect(err.errors).toEqual({ amount: ["required"] });
	});

	test("does not retry 5xx on POST /trades", async () => {
		const { fn, calls } = mockFetch([{ status: 502, body: "bad gateway" }]);
		await expect(
			client(fn).trades.create({
				symbol: "SPY",
				direction: "BUY",
				currency: "USD",
				order_type: "MARKET",
				amount: 1,
			}),
		).rejects.toThrow();
		expect(calls).toHaveLength(1);
	});
});

describe("trade validation (no request sent)", () => {
	const { fn, calls } = mockFetch([]);
	const c = client(fn);
	const base = { symbol: "SPY", direction: "BUY", currency: "USD" } as const;

	test.each([
		[
			"both amount and shares",
			{ ...base, order_type: "MARKET", amount: 1, shares: 1 },
		],
		["neither amount nor shares", { ...base, order_type: "MARKET" }],
		[
			"LIMIT with amount instead of shares",
			{
				...base,
				order_type: "LIMIT",
				amount: 2,
				limit_price: 700,
				time_in_force: "DAY",
			},
		],
		[
			"LIMIT without limit_price",
			{ ...base, order_type: "LIMIT", shares: 1, time_in_force: "DAY" },
		],
		[
			"LIMIT without time_in_force",
			{ ...base, order_type: "LIMIT", shares: 1, limit_price: 700 },
		],
		["STOP without stop_price", { ...base, order_type: "STOP", shares: 1 }],
		[
			"non-USD currency",
			{ ...base, currency: "EUR", order_type: "MARKET", amount: 1 },
		],
		[
			"lowercase symbol",
			{ ...base, symbol: "spy", order_type: "MARKET", amount: 1 },
		],
		["negative amount", { ...base, order_type: "MARKET", amount: -1 }],
	])("rejects %s", (_name, input) => {
		// biome-ignore lint/suspicious/noExplicitAny: deliberately invalid input
		expect(() => c.trades.create(input as any)).toThrow(WallbitInputError);
		expect(calls).toHaveLength(0);
	});

	test("rejects internal operation to the same account", () => {
		expect(() =>
			c.operations.internal({
				currency: "USD",
				from: "DEFAULT",
				to: "DEFAULT",
				amount: 5,
			}),
		).toThrow(WallbitInputError);
	});
});
