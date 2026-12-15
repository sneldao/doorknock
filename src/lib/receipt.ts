import { createHash } from "node:crypto";

// Tamper-evident run receipt — inherited from RelayProof (evidence receipts)
// and Airlock's per-document `.airlock.json` records. Canonical JSON
// (recursively sorted keys) hashed with SHA-256 over the finished brief,
// retained developments, verdict line, sealed sources and their metadata.
// Recomputing it over a stored run must reproduce the same hash; the
// morning-briefing script records it in metadata.json next to artifact hashes.

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
}

export function runReceipt(payload: unknown): string {
  return createHash("sha256").update(canonical(payload)).digest("hex");
}
