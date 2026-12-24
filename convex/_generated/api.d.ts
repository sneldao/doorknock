/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as briefGuard from "../briefGuard.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as messagingStore from "../messagingStore.js";
import type * as photon from "../photon.js";
import type * as photonAgent from "../photonAgent.js";
import type * as pilotPromise from "../pilotPromise.js";
import type * as runs from "../runs.js";
import type * as watchlist from "../watchlist.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  briefGuard: typeof briefGuard;
  crons: typeof crons;
  http: typeof http;
  messagingStore: typeof messagingStore;
  photon: typeof photon;
  photonAgent: typeof photonAgent;
  pilotPromise: typeof pilotPromise;
  runs: typeof runs;
  watchlist: typeof watchlist;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  photon: import("@photon-ai/convex/_generated/component.js").ComponentApi<"photon">;
};
