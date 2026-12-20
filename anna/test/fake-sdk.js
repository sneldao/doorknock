// Minimal fake SDK for listing captures and browser QA — mirrors the real
// bridge shapes: {ok:true,result} / {ok:false,error} envelopes over HTTP
// test endpoints.

const rpc = (path, body) =>
  fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) }).then((r) => r.json());

const __q = new URLSearchParams(location.search);
if (Number.isFinite(+(__q.get("watchdogms") || NaN))) {
  globalThis.__DOORKNOCK_BOOT_WATCHDOG_MS = +__q.get("watchdogms");
}

export const AnnaAppRuntime = {
  async connect() {
    const boot = await fetch("/__startup").then((r) => r.json()).catch(() => ({}));
    if (boot.delayMs) await new Promise((r) => setTimeout(r, boot.delayMs));
    if (boot.fail) throw new Error("startup fail injected");
    const listeners = {};
    return {
      window: {
        set_title: async () => ({ ok: true }),
        open_view: async () => ({ ok: true, result: { window_uuid: "fake-wid" } }),
      },
      chat: {
        append_artifact: async () => ({ ok: true, result: { artifact_id: "fake-artifact" } }),
      },
      storage: {
        get: async (args) => {
          // ?poison=checkpoint returns a checkpoint-shaped value that throws
          // while the validator inspects it (non-enumerable getter, so it
          // survives no serialisation path — it is injected at the SDK).
          if (__q.get("poison") === "checkpoint" && args?.key === "doorknock/active-task") {
            const request = { kind: "general", meetingAt: "soon", notes: "" };
            Object.defineProperty(request, "subject", {
              enumerable: true,
              get() { throw new Error("poisoned checkpoint field"); },
            });
            return { ok: true, result: { value: { v: 1, id: "poison-1", stage: "sweeping", request } } };
          }
          const r = await rpc("/__kv", { op: "get", ...args });
          // Propagate injected faults as SDK-style envelopes — the caller's
          // unwrap() must see the failure, not a success-shaped undefined.
          if (r && r.ok === false) return r;
          return { ok: true, result: { value: r?.value } };
        },
        set: (args) => rpc("/__kv", { op: "set", ...args }),
        list: async (args) => {
          const r = await rpc("/__kv", { op: "list", ...args });
          if (r && r.ok === false) return r;
          return { ok: true, result: r };
        },
        delete: (args) => rpc("/__kv", { op: "delete", ...args }),
      },
      web: {
        search: (args) => rpc("/__search", args),
      },
      llm: {
        complete: (req) => rpc("/__llm", req),
        // catalog fixture — CU-priced preferred model; ?noPricing=1 empties it
        catalog: async () => ({
          ok: true,
          result: {
            models: __q.has("noPricing")
              ? []
              : [{ isUserPreferred: true, pricing: { unit: "per_million_tokens", inputCU: 12, outputCU: 60 } }],
          },
        }),
      },
      entryPayload: (await (await fetch("/__entry")).json()).payload ?? null,
      on(event, cb) {
        (listeners[event] ||= []).push(cb);
        globalThis.__pushPayload = (p) => cb(p);
      },
    };
  },
};
