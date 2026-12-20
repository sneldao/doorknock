// In-memory fake host for node tests — mirrors the SDK call shapes:
// storage.get → {value, exists}, storage.set → {etag}, storage.list →
// {items:[{key}], next_cursor}, web.search → {results:[…]}, llm.complete →
// {content:{text}, stopReason, usage}.

export function fakeAnna({ search, llm } = {}) {
  const store = new Map();
  const calls = { search: [], llm: [], set: [], get: [] };

  const anna = {
    store,
    calls,
    storage: {
      get: async ({ key }) => {
        calls.get.push(key);
        return {
          value: store.has(key) ? store.get(key) : null,
          exists: store.has(key),
          etag: null,
        };
      },
      set: async ({ key, value }) => {
        calls.set.push(key);
        store.set(key, value);
        return { etag: "fake-etag" };
      },
      list: async ({ prefix } = {}) => ({
        items: [...store.keys()]
          .filter((k) => !prefix || k.startsWith(prefix))
          .map((key) => ({ key })),
        next_cursor: null,
      }),
      delete: async ({ key }) => {
        calls.del = calls.del ?? [];
        calls.del.push(key);
        store.delete(key);
        return {};
      },
    },
    web: {
      search: async (args) => {
        calls.search.push(args);
        return search ? search(args) : { results: [] };
      },
    },
    llm: {
      complete: async (req) => {
        calls.llm.push(req);
        return llm ? llm(req) : { content: { type: "text", text: "{}" }, stopReason: "endTurn" };
      },
      // Catalog fixture: one CU-priced model marked as the user preference.
      catalog: async () => ({
        models: [
          {
            id: "fake-model-1",
            name: "Fake Flash",
            isUserPreferred: true,
            pricing: { unit: "per_million_tokens", inputCU: 12, outputCU: 60 },
          },
        ],
      }),
    },
    window: {
      set_title: async () => ({}),
      open_view: async () => ({ window_uuid: "fake-wid" }),
    },
    chat: {
      append_artifact: async () => ({ artifact_id: "fake-artifact" }),
    },
    entryPayload: null,
    on: () => {},
  };
  return anna;
}
