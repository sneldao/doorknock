// Public source lookups — shared types for the optional Monid-backed
// caption/post lookup. No server-only imports here; safe for client bundles.

import { z } from "zod";

export const PublicLookup = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("caption"),
    videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  }),
  z.strictObject({
    kind: z.literal("post"),
    query: z.string().trim().min(2).max(120),
  }),
]);
export type PublicLookup = z.infer<typeof PublicLookup>;

export type SourceResult =
  | {
      kind: "caption";
      videoId: string;
      segments: { startMs: number; text: string }[];
      truncated?: boolean;
    }
  | {
      kind: "post";
      posts: { url: string; title: string; text: string; published: string }[];
    };

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);

/** Normalize a user paste to a bare 11-char YouTube video id, or null.
 *  Accepts a bare id or https URLs on youtube.com / www.youtube.com /
 *  m.youtube.com (/watch?v=ID or /shorts/ID) and youtu.be/ID. Rejects
 *  credentials, non-default ports, other hosts and non-https schemes —
 *  nothing but the id is carried forward. */
export function youtubeId(raw: string): string | null {
  const s = raw.trim();
  if (YT_ID.test(s)) return s;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  if (u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  if (!YT_HOSTS.has(host)) return null;
  let id: string | null = null;
  if (host === "youtu.be") {
    const m = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(u.pathname);
    if (m) id = m[1];
  } else if (u.pathname === "/watch") {
    const v = u.searchParams.get("v");
    if (v && YT_ID.test(v)) id = v;
  } else {
    const m = /^\/shorts\/([A-Za-z0-9_-]{11})\/?$/.exec(u.pathname);
    if (m) id = m[1];
  }
  return id;
}
