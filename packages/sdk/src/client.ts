import { errorForStatus, WallbitInputError } from "./errors.ts";
import type {
	AccountDetailsQuery,
	AccountDetailsResponse,
	AssetResponse,
	AssetsQuery,
	AssetsResponse,
	CardsResponse,
	CheckingBalanceResponse,
	FeesRequest,
	FeesResponse,
	InternalOperationRequest,
	InternalOperationResponse,
	RateQuery,
	RateResponse,
	RevokeApiKeyResponse,
	StocksBalanceResponse,
	TradeRequest,
	TradeResponse,
	Transaction,
	TransactionsQuery,
	TransactionsResponse,
	UpdateCardStatusRequest,
	UpdateCardStatusResponse,
	WalletsQuery,
	WalletsResponse,
} from "./types.ts";
import { validateInternalOperation, validateTrade } from "./validate.ts";

export const DEFAULT_BASE_URL = "https://api.wallbit.io";
const API_PREFIX = "/api/public/v1";
const SDK_VERSION = "0.1.0";

export interface WallbitClientOptions {
	/** API key. Defaults to `process.env.WALLBIT_API_KEY`. */
	apiKey?: string;
	/** Defaults to https://api.wallbit.io */
	baseUrl?: string;
	/** Max retries on HTTP 429. Default 3. */
	maxRetries?: number;
	/** Per-request timeout in ms. Default 30000. */
	timeoutMs?: number;
	/** Custom fetch (tests, proxies). Defaults to global fetch. */
	fetch?: typeof fetch;
	/** Appended to the default User-Agent. */
	userAgent?: string;
	/** Injectable sleep, for tests. */
	sleep?: (ms: number) => Promise<void>;
}

type Method = "GET" | "POST" | "PATCH" | "DELETE";
type QueryValue = string | number | boolean | undefined | null;

interface RequestOptions {
	query?: Record<string, QueryValue>;
	body?: unknown;
}

export class WallbitClient {
	readonly #apiKey: string;
	readonly #baseUrl: string;
	readonly #maxRetries: number;
	readonly #timeoutMs: number;
	readonly #fetch: typeof fetch;
	readonly #userAgent: string;
	readonly #sleep: (ms: number) => Promise<void>;

	constructor(options: WallbitClientOptions = {}) {
		const apiKey = options.apiKey ?? readEnv("WALLBIT_API_KEY");
		if (!apiKey) {
			throw new WallbitInputError(
				"Missing API key: pass `apiKey` or set the WALLBIT_API_KEY environment variable.",
			);
		}
		this.#apiKey = apiKey;
		this.#baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
		this.#maxRetries = options.maxRetries ?? 3;
		this.#timeoutMs = options.timeoutMs ?? 30_000;
		this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
		this.#userAgent = [`crafter-wallbit-sdk/${SDK_VERSION}`, options.userAgent]
			.filter(Boolean)
			.join(" ");
		this.#sleep =
			options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
	}

	readonly balance = {
		/** GET /balance/checking — checking (DEFAULT) account balances. */
		checking: () =>
			this.request<CheckingBalanceResponse>("GET", "/balance/checking"),
		/** GET /balance/stocks — investment portfolio; the `USD` row is investable cash. */
		stocks: () => this.request<StocksBalanceResponse>("GET", "/balance/stocks"),
	};

	readonly transactions = {
		/** GET /transactions — paginated, filterable history. */
		list: (query: TransactionsQuery = {}) =>
			this.request<TransactionsResponse>("GET", "/transactions", { query }),
		/** Iterates every transaction across pages matching the filters. */
		iterate: (query: Omit<TransactionsQuery, "page"> = {}) =>
			this.#iterateTransactions(query),
	};

	readonly trades = {
		/**
		 * POST /trades — places an order. Validated locally first. The response has no
		 * order id; track execution through `transactions.list({ type: "TRADE" })`.
		 */
		create: (input: TradeRequest) => {
			validateTrade(input);
			return this.request<TradeResponse>("POST", "/trades", { body: input });
		},
	};

	readonly fees = {
		/** POST /fees — fee configuration for the user's tier (only `TRADE` today). */
		get: (input: FeesRequest = { type: "TRADE" }) =>
			this.request<FeesResponse>("POST", "/fees", { body: input }),
	};

	readonly accountDetails = {
		/** GET /account-details — bank details for ACH/SEPA deposits. */
		get: (query: AccountDetailsQuery = {}) =>
			this.request<AccountDetailsResponse>("GET", "/account-details", {
				query,
			}),
	};

	readonly wallets = {
		/** GET /wallets — crypto deposit addresses. */
		list: (query: WalletsQuery = {}) =>
			this.request<WalletsResponse>("GET", "/wallets", { query }),
	};

	readonly rates = {
		/** GET /rates — stored exchange rate for a currency pair. */
		get: (query: RateQuery) =>
			this.request<RateResponse>("GET", "/rates", { query }),
	};

	readonly assets = {
		/** GET /assets — paginated catalog. */
		list: (query: AssetsQuery = {}) =>
			this.request<AssetsResponse>("GET", "/assets", { query }),
		/** GET /assets/{symbol} — details and current price. */
		get: (symbol: string) =>
			this.request<AssetResponse>(
				"GET",
				`/assets/${encodeURIComponent(symbol.toUpperCase())}`,
			),
	};

	readonly operations = {
		/** POST /operations/internal — move funds between DEFAULT (checking) and INVESTMENT. */
		internal: (input: InternalOperationRequest) => {
			validateInternalOperation(input);
			return this.request<InternalOperationResponse>(
				"POST",
				"/operations/internal",
				{
					body: input,
				},
			);
		},
	};

	readonly cards = {
		/** GET /cards */
		list: () => this.request<CardsResponse>("GET", "/cards"),
		/** PATCH /cards/{uuid}/status */
		updateStatus: (cardUuid: string, input: UpdateCardStatusRequest) =>
			this.request<UpdateCardStatusResponse>(
				"PATCH",
				`/cards/${encodeURIComponent(cardUuid)}/status`,
				{ body: input },
			),
	};

	readonly apiKey = {
		/** DELETE /api-key — permanently revokes the key this client uses. Irreversible. */
		revoke: () => this.request<RevokeApiKeyResponse>("DELETE", "/api-key"),
	};

	async *#iterateTransactions(
		query: Omit<TransactionsQuery, "page">,
	): AsyncGenerator<Transaction> {
		let page = 1;
		for (;;) {
			const res = await this.transactions.list({ ...query, page });
			const items = res.data?.data ?? [];
			for (const item of items) yield item;
			const pages = res.data?.pages ?? 1;
			if (page >= pages || items.length === 0) return;
			page++;
		}
	}

	/**
	 * Low-level request. Only HTTP 429 is retried: the request was rejected, so a
	 * retried POST /trades cannot duplicate an order. Network errors and 5xx are
	 * never retried, because a write may have gone through.
	 */
	async request<T>(
		method: Method,
		path: string,
		options: RequestOptions = {},
	): Promise<T> {
		const url = new URL(this.#baseUrl + API_PREFIX + path);
		for (const [key, value] of Object.entries(options.query ?? {})) {
			if (value !== undefined && value !== null)
				url.searchParams.set(key, String(value));
		}

		const headers: Record<string, string> = {
			"X-API-Key": this.#apiKey,
			Accept: "application/json",
			"User-Agent": this.#userAgent,
		};
		if (options.body !== undefined)
			headers["Content-Type"] = "application/json";

		for (let attempt = 0; ; attempt++) {
			const res = await this.#fetch(url, {
				method,
				headers,
				body:
					options.body !== undefined ? JSON.stringify(options.body) : undefined,
				signal: AbortSignal.timeout(this.#timeoutMs),
			});
			const body = await parseBody(res);

			if (res.ok) return body as T;

			if (res.status === 429) {
				const delay = retryDelayMs(res, body, attempt);
				if (attempt < this.#maxRetries) {
					await this.#sleep(delay);
					continue;
				}
				throw errorForStatus(429, body, delay);
			}
			throw errorForStatus(res.status, body);
		}
	}
}

function readEnv(name: string): string | undefined {
	const proc = (
		globalThis as { process?: { env?: Record<string, string | undefined> } }
	).process;
	return proc?.env?.[name] || undefined;
}

async function parseBody(res: Response): Promise<unknown> {
	const text = await res.text();
	if (!text) return null;
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}

/** Retry-After header (seconds or date), then body `retry_after`, then exponential backoff. */
export function retryDelayMs(
	res: Response,
	body: unknown,
	attempt: number,
): number {
	const header = res.headers.get("retry-after");
	if (header) {
		const seconds = Number(header);
		if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
		const date = Date.parse(header);
		if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
	}
	const fromBody = (body as { retry_after?: unknown } | null)?.retry_after;
	if (typeof fromBody === "number" && Number.isFinite(fromBody))
		return fromBody * 1000;
	return 2 ** attempt * 1000 + Math.floor(Math.random() * 250);
}
