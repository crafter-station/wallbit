import { WallbitInputError } from "./errors.ts";
import type { InternalOperationRequest, TradeRequest } from "./types.ts";

const SYMBOL = /^[A-Z0-9.-]{1,15}$/;

function positive(name: string, value: unknown): void {
	if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
		throw new WallbitInputError(`${name} must be a positive number`);
	}
}

/** Local checks mirroring the OpenAPI contract, so bad orders never reach the API. */
export function validateTrade(input: TradeRequest): void {
	if (!input.symbol || !SYMBOL.test(input.symbol)) {
		throw new WallbitInputError(
			`Invalid symbol "${input.symbol}" (expected uppercase ticker)`,
		);
	}
	if (input.direction !== "BUY" && input.direction !== "SELL") {
		throw new WallbitInputError("direction must be BUY or SELL");
	}
	if (input.currency !== "USD") {
		throw new WallbitInputError(
			"currency must be USD (the only currency the API supports)",
		);
	}

	const hasAmount = input.amount !== undefined;
	const hasShares = input.shares !== undefined;
	if (hasAmount === hasShares) {
		throw new WallbitInputError(
			"Specify exactly one of amount (USD) or shares",
		);
	}
	if (hasAmount) positive("amount", input.amount);
	if (hasShares) positive("shares", input.shares);

	const type = input.order_type;
	const needsLimit = type === "LIMIT" || type === "STOP_LIMIT";
	const needsStop = type === "STOP" || type === "STOP_LIMIT";

	if (needsLimit) positive("limit_price", input.limit_price);
	else if (input.limit_price !== undefined) {
		throw new WallbitInputError(
			`limit_price is only valid for LIMIT and STOP_LIMIT orders`,
		);
	}
	if (needsStop) positive("stop_price", input.stop_price);
	else if (input.stop_price !== undefined) {
		throw new WallbitInputError(
			`stop_price is only valid for STOP and STOP_LIMIT orders`,
		);
	}
	// Observed live (2026-12-07): the API answers 422 "The shares field is required
	// when order type is LIMIT" for amount-based LIMIT orders, despite the spec.
	if (type === "LIMIT" && hasAmount) {
		throw new WallbitInputError(
			"LIMIT orders require shares; amount (USD) is only accepted for MARKET orders",
		);
	}
	if (type === "LIMIT" && !input.time_in_force) {
		throw new WallbitInputError(
			"time_in_force (DAY or GTC) is required for LIMIT orders",
		);
	}
	if (
		input.time_in_force !== undefined &&
		input.time_in_force !== "DAY" &&
		input.time_in_force !== "GTC"
	) {
		throw new WallbitInputError("time_in_force must be DAY or GTC");
	}
	if (!["MARKET", "LIMIT", "STOP", "STOP_LIMIT"].includes(type)) {
		throw new WallbitInputError(
			"order_type must be MARKET, LIMIT, STOP or STOP_LIMIT",
		);
	}
}

export function validateInternalOperation(
	input: InternalOperationRequest,
): void {
	const accounts = ["DEFAULT", "INVESTMENT"];
	if (!accounts.includes(input.from) || !accounts.includes(input.to)) {
		throw new WallbitInputError("from and to must be DEFAULT or INVESTMENT");
	}
	if (input.from === input.to)
		throw new WallbitInputError("from and to must differ");
	positive("amount", input.amount);
	if (input.amount < 1)
		throw new WallbitInputError("amount must be at least 1");
}
