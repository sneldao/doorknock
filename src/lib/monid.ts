// Server-only Monid adapter — called exclusively by /api/public-sources.
// Never imported by client code. Fails closed on every ambiguity:
// an inspect response must describe a zero-USD flat-price free tool with a
// recognizable input schema before any /run request is made.

import {
  PublicLookup,
  youtubeId,
  type SourceResult,
} from "./public-sources";

const INSPECT_URL = "https://api.monid.ai/v1/inspect";
const RUN_URL = "https://api.monid.ai/v1/run";
const TIMEOUT_MS = 15_000;

const MAX_SEGMENTS = 3000;
const MAX_SEGMENT_CHARS = 512;
const MAX_POSTS = 5;

export class MonidError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const toolFor = (kind: PublicLookup["kind"]) => ({
  provider: "sft",
  endpoint: kind === "caption" ? "/free/youtube/transcript" : "/free/reddit/search",
});

async function postJson(
  send: typeof fetch,
  url: string,
  apiKey: string,
  body: unknown,
): Promise<unknown> {
  let res: Response;
  try {
    res = await send(url, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new MonidError(502, "Upstream request failed.");
  }
  if (res.status === 404) throw new MonidError(502, "Lookup unavailable.");
  if (res.status === 429) throw new MonidError(502, "Upstream is busy — try later.");
  if (!res.ok) throw new MonidError(502, "Lookup unavailable."); // never reflect upstream bodies
  try {
    return await res.json();
  } catch {
    throw new MonidError(502, "Upstream returned unreadable data.");
  }
}

// ── inspect — allowlisted tool, exact free flat price, known input schema ──

interface InspectOk {
  inputBody: Record<string, unknown>;
  required: string[];
}

const CAPTION_FIELDS = ["videoId", "url", "videoUrl", "video", "urlOrId"] as const;

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Deep-check that the price object is EXACTLY `{type:"PER_CALL",
 *  amount:{currency:"USD",value:0}}` — no extra fee or tier keys anywhere. */
function isZeroUsdFlat(price: unknown): boolean {
  const p = asRecord(price);
  if (!p) return false;
  if (Object.keys(p).sort().join(",") !== "amount,type") return false;
  if (p.type !== "PER_CALL") return false;
  const amount = asRecord(p.amount);
  if (!amount) return false;
  if (Object.keys(amount).sort().join(",") !== "currency,value") return false;
  return amount.currency === "USD" && amount.value === 0;
}

/** The inspect response IS the endpoint detail object (top-level, not
 *  wrapped in `tool`) per the official OpenAPI. Fail closed on anything else. */
function inspectTool(raw: unknown, want: { provider: string; endpoint: string }): InspectOk {
  const match = asRecord(raw);
  if (!match || match.provider !== want.provider || match.endpoint !== want.endpoint)
    throw new MonidError(502, "Lookup unavailable.");

  if (!isZeroUsdFlat(match.price)) throw new MonidError(502, "Lookup is not a free zero-USD endpoint.");

  const tags = Array.isArray(match.tags) ? match.tags : [];
  if (!tags.includes("free")) throw new MonidError(502, "Lookup unavailable.");

  const input = asRecord(match.input);
  // an explicit non-json body type, or required path/query fields we cannot
  // supply, both fail closed
  if (input?.bodyType !== undefined && input.bodyType !== "json")
    throw new MonidError(502, "Lookup unavailable.");
  const pathReq = asRecord(input?.pathParams)?.required;
  const queryReq = asRecord(input?.queryParams)?.required;
  if ((Array.isArray(pathReq) && pathReq.length) || (Array.isArray(queryReq) && queryReq.length))
    throw new MonidError(502, "Lookup unavailable.");

  const body = asRecord(input?.body);
  const properties = asRecord(body?.properties);
  if (!body || !properties) throw new MonidError(502, "Lookup unavailable.");
  if (body.required !== undefined && !Array.isArray(body.required))
    throw new MonidError(502, "Lookup unavailable.");
  const required = (body.required ?? []) as unknown[];
  if (required.some((r) => typeof r !== "string"))
    throw new MonidError(502, "Lookup unavailable.");

  return { inputBody: properties, required: required as string[] };
}

/** Resolve the request body against the inspected schema. Returns null
 *  (fail closed) when no documented field fits or the shape is ambiguous. */
function buildBody(request: PublicLookup, ins: InspectOk): Record<string, unknown> | null {
  const props = ins.inputBody;
  const known = new Set(Object.keys(props));
  const isStringField = (k: string) => {
    const s = asRecord(props[k]);
    return s !== null && s.type === "string";
  };

  if (request.kind === "caption") {
    const candidates = CAPTION_FIELDS.filter((f) => known.has(f) && isStringField(f));
    if (candidates.length !== 1) return null; // absent or ambiguous — never guess
    const field = candidates[0];
    // every declared required field must be exactly the one we can fill
    if (ins.required.some((r) => r !== field)) return null;
    const value =
      field === "url" || field === "videoUrl"
        ? `https://www.youtube.com/watch?v=${request.videoId}`
        : request.videoId;
    return { [field]: value };
  }

  // post
  if (!isStringField("query")) return null;
  const body: Record<string, unknown> = { query: request.query };
  if (known.has("limit")) {
    const type = asRecord(props.limit)?.type;
    if (type !== "integer" && type !== "number") return null;
    body.limit = MAX_POSTS;
  }
  if (ins.required.some((r) => !Object.hasOwn(body, r))) return null;
  return body;
}

// ── run output validation ─────────────────────────────────────────────────

function isZeroCost(v: unknown): boolean {
  if (v === null || v === undefined) return true; // absent cost field tolerated
  if (v === 0) return true;
  const r = asRecord(v);
  if (!r) return false;
  return isZeroUsdFlat(r) || (r.currency === "USD" && r.value === 0);
}

function captionResult(videoId: string, output: unknown): SourceResult {
  const out = asRecord(output);
  if (!out) throw new MonidError(502, "Lookup unavailable.");
  // the returned videoId must be present and match the requested one
  if (out.videoId !== videoId)
    throw new MonidError(502, "Lookup returned a different video.");
  const segs = Array.isArray(out.segments) ? out.segments : [];
  const segments = segs
    .map(asRecord)
    .filter(
      (s): s is Record<string, unknown> =>
        s !== null &&
        typeof s.startMs === "number" &&
        Number.isSafeInteger(s.startMs) &&
        s.startMs >= 0 &&
        typeof s.text === "string" &&
        s.text.trim().length > 0,
    )
    .slice(0, MAX_SEGMENTS)
    .map((s) => ({ startMs: s.startMs as number, text: (s.text as string).slice(0, MAX_SEGMENT_CHARS) }));
  if (!segments.length) throw new MonidError(502, "No captions available for this video.");
  return { kind: "caption", videoId, segments, truncated: segs.length > MAX_SEGMENTS || undefined };
}

const REDDIT_LINK = /^https:\/\/(www\.)?reddit\.com\/r\/[^/]+\/comments\/[A-Za-z0-9]+/;

function postResult(output: unknown): SourceResult {
  const out = Array.isArray(output) ? output : asRecord(output);
  const list = Array.isArray(out)
    ? out
    : out
      ? ((out.posts ?? out.results ?? out.items) as unknown)
      : null;
  if (!Array.isArray(list)) throw new MonidError(502, "Lookup unavailable.");
  const posts = list
    .map(asRecord)
    .map((p) => {
      if (!p) return null;
      const title = typeof p.title === "string" ? p.title.slice(0, 300) : "";
      const text = typeof p.text === "string" ? p.text.slice(0, MAX_SEGMENT_CHARS) : "";
      const published =
        typeof p.postedAt === "string" && /^\d{4}-\d{2}-\d{2}(T|$)/.test(p.postedAt)
          ? p.postedAt.slice(0, 10)
          : "";
      // canonical reddit link only — strip query/hash, or build from a safe id
      let url = "";
      if (typeof p.url === "string") {
        const clean = p.url.split(/[?#]/)[0];
        if (REDDIT_LINK.test(clean)) url = clean;
      }
      if (!url && typeof p.id === "string" && /^[A-Za-z0-9]+$/.test(p.id)) {
        url = `https://www.reddit.com/comments/${p.id}`;
      }
      if (!url || !title) return null;
      return { url, title, text, published };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .slice(0, MAX_POSTS);
  if (!posts.length) throw new MonidError(502, "No matching posts found.");
  return { kind: "post", posts };
}

/** Inspect the allowlisted free tool, then run it at maxCost 0.
 *  Throws MonidError on every non-conforming shape — no fallback, no retry. */
export async function lookupPublicSource(
  request: PublicLookup,
  apiKey: string,
  send: typeof fetch = fetch,
): Promise<SourceResult> {
  const tool = toolFor(request.kind);
  const inspect = await postJson(send, INSPECT_URL, apiKey, tool);
  const ins = inspectTool(inspect, tool);
  const body = buildBody(request, ins);
  if (!body) throw new MonidError(502, "Lookup input shape is not supported.");

  const runRaw = await postJson(send, RUN_URL, apiKey, { ...tool, input: { body }, maxCost: 0 });
  const run = asRecord(runRaw);
  if (!run) throw new MonidError(502, "Lookup unavailable.");
  if (run.status === "BLOCKED") throw new MonidError(403, "Lookup was blocked.");
  if (run.status !== "COMPLETED") throw new MonidError(502, "Lookup did not complete.");
  const provider = asRecord(run.providerResponse);
  const http = provider?.httpStatus;
  if (typeof http !== "number" || http < 200 || http >= 300)
    throw new MonidError(502, "Lookup failed upstream.");
  if (!isZeroCost(run.cost)) throw new MonidError(502, "Lookup reported a nonzero cost.");

  if (request.kind === "caption") {
    // sanity: a bare-id request must match the returned video
    if (youtubeId(request.videoId) !== request.videoId)
      throw new MonidError(502, "Lookup unavailable.");
    return captionResult(request.videoId, run.output);
  }
  return postResult(run.output);
}
