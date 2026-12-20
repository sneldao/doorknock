// Research cost estimate — upfront CU projection shown before any billable
// run. Anna reports CU; conversion to Energy is unconfirmed and no measured
// figure is claimed. Actual charges depend on the model, the search provider
// and retries — this is a clearly-labelled high-usage scenario, not a cap.

const SEARCH_CU = 13.8; // basic-depth search, per Anna docs
const SEARCHES = 4; // 1 identity + 3 last-30-day news

// High-usage scenario token assumptions (prompt sizes, not measured):
//  - fresh: planning call ~1,000 in / 1,024 out; one draft ~12,000 in /
//    8,192 out; two longer truncation retries ~12,000 in / 24,000 out each
//  - resume (sweep sealed): no searches, same drafting calls (~36,000 in /
//    56,192 out)
const TOKENS = {
  fresh: { input: 1_000 + 3 * 12_000, output: 1_024 + 8_192 + 2 * 24_000 },
  resume: { input: 36_000, output: 56_192 },
};

const num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Validate a catalog pricing object — must be per-million-token CU pricing
 *  with finite nonnegative rates. Returns a normalized copy or null when the
 *  pricing can't be trusted. */
export function validPricing(pricing) {
  if (!pricing || typeof pricing !== "object") return null;
  if (pricing.unit !== "per_million_tokens") return null;
  if (!num(pricing.inputCU) || !num(pricing.outputCU)) return null;
  return { unit: pricing.unit, inputCU: pricing.inputCU, outputCU: pricing.outputCU };
}

/** Pull the user-preferred model's pricing from an unwrapped
 *  anna.llm.catalog({serviceType:"text"}) result, or null. */
export function preferredPricing(catalog) {
  const models = catalog?.models;
  if (!Array.isArray(models)) return null;
  const model = models.find((m) => m?.isUserPreferred) ?? null;
  return validPricing(model?.pricing);
}

/** Conservative composite pricing: the highest input and output rates
 *  across every validly-priced catalog entry. Never underestimates any
 *  single model's rates; used when the user's selected model is outside
 *  the hosted catalog (BYOK) so no entry is flagged user-preferred. */
export function worstCasePricing(catalog) {
  const models = catalog?.models;
  if (!Array.isArray(models)) return null;
  let inputCU = null;
  let outputCU = null;
  for (const m of models) {
    const p = validPricing(m?.pricing);
    if (!p) continue;
    if (inputCU === null || p.inputCU > inputCU) inputCU = p.inputCU;
    if (outputCU === null || p.outputCU > outputCU) outputCU = p.outputCU;
  }
  if (inputCU === null || outputCU === null) return null;
  return { unit: "per_million_tokens", inputCU, outputCU };
}

/** Pricing for the estimate, with provenance. preferred → worst-case across
 *  the catalog. Returns {pricing, basis} or null when nothing is priced. */
export function estimatePricing(catalog) {
  const preferred = preferredPricing(catalog);
  if (preferred) return { pricing: preferred, basis: "preferred" };
  const worst = worstCasePricing(catalog);
  if (worst) return { pricing: worst, basis: "worst-case" };
  return null;
}

/**
 * estimateResearch(pricing, resume) → {cu, searchCU, inputTokens,
 * outputTokens, pricing} or null on invalid pricing.
 * `cu` is Math.ceil of the whole scenario — an estimate, not a measurement.
 */
export function estimateResearch(pricing, resume = false) {
  const p = validPricing(pricing);
  if (!p) return null;
  const t = resume ? TOKENS.resume : TOKENS.fresh;
  const searchCU = resume ? 0 : SEARCHES * SEARCH_CU;
  const cu = Math.ceil(searchCU + (t.input * p.inputCU + t.output * p.outputCU) / 1e6);
  return {
    cu,
    searchCU,
    inputTokens: t.input,
    outputTokens: t.output,
    searches: resume ? 0 : SEARCHES,
    pricing: p,
    disclaimer:
      "Anna reports CU. Energy conversion unconfirmed. Actual charges depend on model, search provider and retries.",
  };
}
