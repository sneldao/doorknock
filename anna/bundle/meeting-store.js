// Meeting persistence adapters — the store contract consumed by
// mountWorkspace: {list(), save(doc), remove(id)}. Key-safe, validates every
// record on read so malformed storage is skipped — never repaired in place
// and never overwritten by a stray write.

import { storageGet, storageSet, storageList, unwrap, withTimeout } from "./session.js";
import { validMeeting } from "./meeting.js";

export const MEETING_PREFIX = "meetings/";
const BROWSER_PREFIX = "doorknock:meetings/";
const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/;

function requireId(doc) {
  const id = doc?.id;
  if (typeof id !== "string" || !SAFE_ID.test(id)) {
    throw new Error("meeting id is missing or unsafe — refusing to write");
  }
  return id;
}

/** Anna host storage adapter over the `meetings/` prefix only. */
export function annaMeetingStore(anna) {
  return {
    async list() {
      const keys = await withTimeout(storageList(anna, MEETING_PREFIX), 10000, "listing meetings");
      const out = [];
      for (const key of keys) {
        if (!key.startsWith(MEETING_PREFIX) || !SAFE_ID.test(key.slice(MEETING_PREFIX.length))) continue;
        // Bound each record read — one hung get must not freeze the desk.
        // A rejected get surfaces as a load error rather than a hidden-empty
        // desk; only structurally invalid records are skipped.
        const doc = await withTimeout(storageGet(anna, key), 8000, `reading ${key}`);
        if (validMeeting(doc) && doc.id === key.slice(MEETING_PREFIX.length)) out.push(doc);
      }
      return out;
    },
    async save(doc) {
      const id = requireId(doc);
      // A hung host write must surface as an error, not a frozen Save.
      return withTimeout(storageSet(anna, `${MEETING_PREFIX}${id}`, doc), 8000, `saving ${id}`);
    },
    async remove(id) {
      if (!SAFE_ID.test(String(id))) throw new Error("unsafe meeting id — refusing to delete");
      return unwrap(await withTimeout(anna.storage.delete({ key: `${MEETING_PREFIX}${id}` }), 8000, "deleting meeting"));
    },
  };
}

/** Browser localStorage adapter over `doorknock:meetings/<id>`. Access is
 *  lazy — a SecurityError from blocked storage surfaces on first use, not at
 *  mount time. */
export function browserMeetingStore(getStorage = () => globalThis.localStorage) {
  const ls = () => getStorage();
  const readAll = () => {
    const s = ls();
    const out = [];
    for (let i = 0; i < s.length; i += 1) {
      const key = s.key(i);
      if (!key?.startsWith(BROWSER_PREFIX)) continue;
      if (!SAFE_ID.test(key.slice(BROWSER_PREFIX.length))) continue;
      try {
        const doc = JSON.parse(s.getItem(key));
        if (validMeeting(doc) && doc.id === key.slice(BROWSER_PREFIX.length)) out.push(doc);
      } catch {
        // malformed record — skip it, leave storage untouched
      }
    }
    return out;
  };
  return {
    list: async () => readAll(),
    async save(doc) {
      const id = requireId(doc);
      ls().setItem(`${BROWSER_PREFIX}${id}`, JSON.stringify(doc));
    },
    async remove(id) {
      if (!SAFE_ID.test(String(id))) throw new Error("unsafe meeting id — refusing to delete");
      ls().removeItem(`${BROWSER_PREFIX}${id}`);
    },
  };
}
