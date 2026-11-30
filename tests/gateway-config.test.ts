import { afterEach, describe, expect, test } from "bun:test";
import { llmConfig } from "@/lib/llm";
import { tavilyConfig, tavilyEnabled } from "@/lib/tavily";

const keys = ["TAVILY_API_KEY", "TAVILY_BASE_URL", "LLM_BASE_URL", "LLM_API_KEY", "LLM_AUTH_MODE", "BIFROST_BASE_URL", "BRIEF_MODEL"] as const;
const saved = new Map<string, string | undefined>();
for (const key of keys) saved.set(key, process.env[key]);

function clear() {
  for (const key of keys) delete process.env[key];
}

afterEach(() => {
  clear();
  for (const key of keys) {
    const value = saved.get(key);
    if (value !== undefined) process.env[key] = value;
  }
});

describe("connector-aware configuration", () => {
  test("tavily uses the default endpoint only when an API key is present", () => {
    clear();
    expect(tavilyEnabled()).toBe(false);
    process.env.TAVILY_API_KEY = "tvly-test";
    expect(tavilyConfig()).toEqual({ endpoint: "https://api.tavily.com/search", apiKey: "tvly-test" });
  });

  test("tavily gateway mode appends /search and does not require a local key", () => {
    clear();
    process.env.TAVILY_BASE_URL = "https://api.sprites.dev/v1/gateway/tavily/conn/";
    expect(tavilyEnabled()).toBe(true);
    expect(tavilyConfig()).toEqual({ endpoint: "https://api.sprites.dev/v1/gateway/tavily/conn/search" });
  });

  test("llm direct mode still uses a local key when supplied", () => {
    clear();
    process.env.LLM_BASE_URL = "https://example.test/v1/";
    process.env.LLM_API_KEY = "sk-test";
    expect(llmConfig()).toMatchObject({ baseUrl: "https://example.test/v1", apiKey: "sk-test" });
  });

  test("llm sprites gateway mode is keyless", () => {
    clear();
    process.env.LLM_BASE_URL = "https://api.sprites.dev/v1/gateway/custom_api/conn/v1";
    const cfg = llmConfig();
    expect(cfg).toMatchObject({ baseUrl: "https://api.sprites.dev/v1/gateway/custom_api/conn/v1" });
    expect(cfg && "apiKey" in cfg).toBe(false);
  });

  test("llm explicit keyless mode works for non-sprites gateways", () => {
    clear();
    process.env.LLM_BASE_URL = "https://gateway.test/v1";
    process.env.LLM_AUTH_MODE = "none";
    const cfg = llmConfig();
    expect(cfg).toMatchObject({ baseUrl: "https://gateway.test/v1" });
    expect(cfg && "apiKey" in cfg).toBe(false);
  });
});
