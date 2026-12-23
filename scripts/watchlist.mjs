#!/usr/bin/env node
/** Operator CLI for the morning-digest watchlist — the only management
 *  surface, since there is deliberately no UI (the cron reads enabled
 *  entries; each entry costs up to one brief + one Kane verification per
 *  day, bounded by the global breakers).
 *
 *  Usage:
 *    node scripts/watchlist.mjs list
 *    node scripts/watchlist.mjs add <subject> [kind] [notes...]
 *    node scripts/watchlist.mjs remove <id-or-subject-prefix>
 *
 *  Env: CONVEX_URL (or NEXT_PUBLIC_CONVEX_URL) + DOORKNOCK_RUN_KEY —
 *  typically sourced from .env.local. */

import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api.js";

const url = (process.env.CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL || "").trim();
const serverKey = (process.env.DOORKNOCK_RUN_KEY || "").trim();
if (!url || !serverKey) {
  console.error("need CONVEX_URL (or NEXT_PUBLIC_CONVEX_URL) and DOORKNOCK_RUN_KEY in env");
  process.exit(1);
}
const client = new ConvexHttpClient(url);

const [cmd, ...rest] = process.argv.slice(2);

async function main() {
  if (cmd === "list") {
    const docs = await client.query(api.watchlist.listEnabled, { serverKey });
    if (!docs.length) return console.log("watchlist is empty — the morning cron has nothing to do");
    for (const d of docs) {
      const last = d.lastRunAt ? new Date(d.lastRunAt).toISOString().slice(0, 16) : "never";
      console.log(`${d._id}  ${d.subject}  [${d.kind}]  last briefed: ${last}${d.notes ? `\n    ${d.notes}` : ""}`);
    }
    return;
  }
  if (cmd === "add") {
    const [subject, kind = "general", ...notesWords] = rest;
    if (!subject) throw new Error("add needs a subject");
    const id = await client.mutation(api.watchlist.addWatchlist, {
      serverKey,
      subject,
      kind,
      notes: notesWords.join(" ") || undefined,
    });
    console.log(`added ${subject} (${id}) — first brief on the next cron run`);
    return;
  }
  if (cmd === "remove") {
    const [needle] = rest;
    if (!needle) throw new Error("remove needs an id or subject prefix");
    const docs = await client.query(api.watchlist.listEnabled, { serverKey });
    const hit = docs.find((d) => d._id === needle) || docs.find((d) => d.subject.toLowerCase().startsWith(needle.toLowerCase()));
    if (!hit) throw new Error(`no enabled watchlist entry matches "${needle}"`);
    await client.mutation(api.watchlist.removeWatchlist, { serverKey, id: hit._id });
    console.log(`removed ${hit.subject} — no further daily briefs`);
    return;
  }
  console.error("commands: list | add <subject> [kind] [notes...] | remove <id-or-subject-prefix>");
  process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
