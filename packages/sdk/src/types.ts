import type { components, operations } from "./generated/schema.ts";

type Schemas = components["schemas"];

type JsonBody<T> = T extends { content: { "application/json": infer B } }
	? B
	: never;
type Ok<Op extends keyof operations> = JsonBody<
	operations[Op]["responses"][200]
>;
type Query<Op extends keyof operations> = operations[Op]["parameters"] extends {
	query?: infer Q;
}
	? NonNullable<Q>
	: never;

export type CheckingBalance = Schemas["CheckingBalance"];
export type StockBalance = Schemas["StockBalance"];
export type Transaction = Schemas["Transaction"];
export type Trade = Schemas["Trade"];
export type TradeRequest = Schemas["TradeRequest"];
export type FeeSetting = Schemas["FeeSetting"];
export type AccountDetails = Schemas["AccountDetails"];
export type ExchangeRate = Schemas["PublicExchangeRate"];
export type Wallet = Schemas["Wallet"];
export type Asset = Schemas["Asset"];

export type CheckingBalanceResponse = Ok<"getCheckingBalance">;
export type StocksBalanceResponse = Ok<"getStocksBalance">;
export type TransactionsResponse = Ok<"listTransactions">;
export type TransactionsQuery = Query<"listTransactions">;
export type TradeResponse = Ok<"createTrade">;
export type FeesResponse = Ok<"getPublicFeeSettings">;
export type AccountDetailsResponse = Ok<"getAccountDetails">;
export type AccountDetailsQuery = Query<"getAccountDetails">;
export type WalletsResponse = Ok<"getWallets">;
export type WalletsQuery = Query<"getWallets">;
export type RateResponse = Ok<"getPublicExchangeRate">;
export type RateQuery = Query<"getPublicExchangeRate">;
export type RevokeApiKeyResponse = Ok<"revokeApiKey">;
export type AssetResponse = Ok<"getAsset">;
export type AssetsResponse = Ok<"listAssets">;
export type AssetsQuery = Query<"listAssets">;
export type InternalOperationRequest = JsonBody<
	NonNullable<operations["internalOperation"]["requestBody"]>
>;
export type InternalOperationResponse = Ok<"internalOperation">;
export type CardsResponse = Ok<"listCards">;
export type UpdateCardStatusRequest = JsonBody<
	NonNullable<operations["updateCardStatus"]["requestBody"]>
>;
export type UpdateCardStatusResponse = Ok<"updateCardStatus">;
export type FeesRequest = Schemas["GetFeesRequest"];
