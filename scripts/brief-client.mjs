// Dependency-free client helpers for approved/public Doorknock run ids.
// Used by scripts/morning-brief.mjs and integrations/mcp — never posts to
// /api/brief, never sends credentials, cookies or extra headers.

/** Locally authored, tool-safe error. Never carries upstream text. */
export class BriefClientError extends Error {}

/** Transport or non-OK HTTP failure — the brief couldn't be reached. */
export class BriefUnavailable extends BriefClientError {}

export const RUN_ID = /^(?:sample|run-[a-zA-Z0-9_-]{1,100})$/;

export function baseOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BriefClientError("Doorknock base URL must be http or https");
  }
  if (url.username || url.password) {
    throw new BriefClientError("Doorknock base URL must not contain credentials");
  }
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new BriefClientError("Doorknock base URL must be a plain origin — no path, query or hash");
  }
  return url.origin;
}

export function briefLinks(base, runId) {
  if (typeof runId !== "string" || !RUN_ID.test(runId)) throw new BriefClientError("Invalid run id");
  const briefUrl = `${baseOrigin(base)}/?run=${encodeURIComponent(runId)}`;
  return {
    briefUrl,
    askUrl: `${briefUrl}#ask`,
    evidenceUrl: `${baseOrigin(base)}/evidence/${encodeURIComponent(runId)}`,
  };
}

async function request(base, runId, path, init, fetchImpl) {
  if (typeof runId !== "string" || !RUN_ID.test(runId)) throw new BriefClientError("Invalid run id");
  let res;
  try {
    res = await fetchImpl(`${baseOrigin(base)}${path}`, {
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(15000),
      ...init,
    });
  } catch {
    throw new BriefUnavailable("Could not reach Doorknock");
  }
  if (res.status === 404)
    throw new BriefUnavailable("Brief unavailable — it may have expired or require sign-in");
  if (res.status === 429) throw new BriefUnavailable("Ask limit reached — try again shortly");
  if (!res.ok) throw new BriefUnavailable(`Doorknock request failed (HTTP ${res.status})`);
  const data = await res.json().catch(() => null);
  if (!data || typeof data !== "object" || data.id !== runId) {
    throw new BriefClientError("Doorknock returned an unexpected response");
  }
  if (
    init.method === "GET"
      ? !Array.isArray(data.briefing?.keyDevelopments) || typeof data.gate?.pass !== "boolean"
      : !Array.isArray(data.answer?.items) || typeof data.answer?.title !== "string"
  ) {
    throw new BriefClientError("Invalid Doorknock response");
  }
  if (data.trust?.receiptStatus === "mismatch") {
    throw new BriefClientError("Brief receipt mismatch — contents may have been edited after sealing");
  }
  return data;
}

export async function readBrief(base, runId, fetchImpl = fetch) {
  return request(base, runId, `/api/runs/${encodeURIComponent(runId)}`, { method: "GET" }, fetchImpl);
}

export async function askBrief(base, runId, question, fetchImpl = fetch) {
  const q = typeof question === "string" ? question.trim() : "";
  if (q.length < 1 || q.length > 400) throw new BriefClientError("Question must be 1-400 characters");
  return request(
    base,
    runId,
    `/api/runs/${encodeURIComponent(runId)}/ask`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: q }),
    },
    fetchImpl,
  );
}
