import { llmConfig } from "@/lib/llm";
import { tavilyConfig } from "@/lib/tavily";

export const runtime = "nodejs";

async function probe(url: string, method: "GET" | "POST" = "GET") {
  const started = Date.now();
  try {
    const res = await fetch(url, { method, signal: AbortSignal.timeout(10_000) });
    return { ok: res.ok, status: res.status, latencyMs: Date.now() - started };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "probe failed", latencyMs: Date.now() - started };
  }
}

export async function GET() {
  const tavily = tavilyConfig();
  const llm = llmConfig();
  const tavilyUsage = process.env.TAVILY_BASE_URL?.trim()
    ? `${process.env.TAVILY_BASE_URL.trim().replace(/\/+$/, "")}/usage`
    : null;
  const llmModels = llm?.baseUrl ? `${llm.baseUrl.replace(/\/+$/, "")}/models` : null;
  const [tavilyProbe, llmProbe] = await Promise.all([
    tavilyUsage ? probe(tavilyUsage) : null,
    llmModels ? probe(llmModels) : null,
  ]);
  return Response.json({
    ok: Boolean(tavilyProbe?.ok && llmProbe?.ok),
    checkedAt: new Date().toISOString(),
    connectors: {
      tavily: {
        configured: Boolean(tavily),
        credentialOnSprite: Boolean(process.env.TAVILY_API_KEY),
        probe: tavilyProbe,
      },
      model: {
        configured: Boolean(llm),
        credentialOnSprite: Boolean(process.env.LLM_API_KEY),
        model: llm?.model ?? null,
        probe: llmProbe,
      },
    },
  });
}
