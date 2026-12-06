/** Base error for every non-2xx response from the Wallbit API. */
export class WallbitError extends Error {
	readonly status: number;
	readonly body: unknown;

	constructor(status: number, body: unknown, message?: string) {
		super(message ?? errorMessage(status, body));
		this.name = new.target.name;
		this.status = status;
		this.body = body;
	}
}

/** 400: the API uses it for insufficient funds on trades. */
export class WallbitBadRequestError extends WallbitError {}
/** 401: missing or invalid API key. */
export class WallbitAuthenticationError extends WallbitError {}
/** 403: the API key lacks the required permission (`read` or `trade`). */
export class WallbitPermissionError extends WallbitError {}
/** 404: resource not found (e.g. unknown symbol or currency pair). */
export class WallbitNotFoundError extends WallbitError {}
/** 412: KYC incomplete, account blocked or in migration. */
export class WallbitPreconditionError extends WallbitError {}

/** 422: validation error; `errors` maps field names to messages when present. */
export class WallbitValidationError extends WallbitError {
	get errors(): Record<string, string[]> | undefined {
		const b = this.body as { errors?: Record<string, string[]> } | null;
		return b && typeof b === "object" ? b.errors : undefined;
	}
}

/** 429: rate limited after exhausting retries. */
export class WallbitRateLimitError extends WallbitError {
	readonly retryAfterMs: number | undefined;

	constructor(status: number, body: unknown, retryAfterMs: number | undefined) {
		super(status, body);
		this.retryAfterMs = retryAfterMs;
	}
}

/** Thrown before any request is sent, when input fails local validation. */
export class WallbitInputError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "WallbitInputError";
	}
}

function errorMessage(status: number, body: unknown): string {
	if (body && typeof body === "object") {
		const b = body as { message?: unknown; error?: unknown };
		const text = [b.error, b.message]
			.filter((x) => typeof x === "string")
			.join(": ");
		if (text) return `Wallbit API ${status}: ${text}`;
	}
	if (typeof body === "string" && body.length > 0 && body.length < 300) {
		return `Wallbit API ${status}: ${body}`;
	}
	return `Wallbit API ${status}`;
}

export function errorForStatus(
	status: number,
	body: unknown,
	retryAfterMs?: number,
): WallbitError {
	switch (status) {
		case 400:
			return new WallbitBadRequestError(status, body);
		case 401:
			return new WallbitAuthenticationError(status, body);
		case 403:
			return new WallbitPermissionError(status, body);
		case 404:
			return new WallbitNotFoundError(status, body);
		case 412:
			return new WallbitPreconditionError(status, body);
		case 422:
			return new WallbitValidationError(status, body);
		case 429:
			return new WallbitRateLimitError(status, body, retryAfterMs);
		default:
			return new WallbitError(status, body);
	}
}
