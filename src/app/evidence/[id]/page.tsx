import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { trustSummary } from "@/lib/brief-answers";
import { readBrief } from "@/lib/run-access";

// /evidence/<runId> — the zero-credential evidence page. A brief recipient
// clicks one link in the digest and sees *why* the document can be trusted:
// the deterministic audit verdict and its findings, the browser-verification
// record with what it cost, the tamper-evident receipt, freshness bands and
// the sealed sources. No login, no keys, nothing to operate — the winners'
// judge-access lesson (Dailies/DappSentinel) applied to recipients.
//
// Visibility follows the run: anonymous briefs live on the shared desk and
// their evidence is public-by-link; signed-in briefs are readable only by
// their owner (readBrief enforces it server-side).

export const runtime = "nodejs";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return { title: `Evidence — ${id} — Doorknock` };
}

function Stamp({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span
      className="inline-block px-2 py-0.5 font-mono text-[11px] uppercase tracking-widest"
      style={{
        border: `1.5px solid ${ok ? "var(--color-verified)" : "var(--color-stamp)"}`,
        color: ok ? "var(--color-verified)" : "var(--color-stamp)",
      }}
    >
      {children}
    </span>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 border-b border-[var(--color-rule)] py-2 last:border-0">
      <span className="mono-label w-36 shrink-0 pt-0.5">{label}</span>
      <div className="min-w-0 flex-1 text-sm leading-relaxed">{children}</div>
    </div>
  );
}

export default async function EvidencePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const run = await readBrief(id);
  if (!run) notFound();

  const trust = trustSummary(run);
  const kane = run.kane;
  const freshnessByHeadline = new Map(
    (run.freshness ?? []).map((f) => [f.headline, f]),
  );
  const metaByUrl = new Map(
    (run.sourceMeta ?? []).map((m) => [m.url, m]),
  );

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <p className="mono-label mb-1">Doorknock evidence record</p>
      <h1 className="font-masthead text-3xl leading-tight">
        {run.briefing.masthead}
      </h1>
      <p className="mt-2 text-sm text-[var(--color-ink-soft)]">
        Everything on this page is recomputed from the sealed run — nothing
        here is a claim the document makes about itself.{" "}
        <Link className="underline decoration-dotted" href={`/?run=${encodeURIComponent(id)}`}>
          Open the brief
        </Link>
      </p>

      <section className="mt-8 border border-[var(--color-rule)] px-5 py-4">
        <h2 className="mono-label mb-3">Source audit — deterministic, no model involved</h2>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Stamp ok={trust.auditPass}>{trust.auditPass ? "audit passed" : "audit failed"}</Stamp>
          <span className="font-mono text-xs text-[var(--color-ink-soft)]">
            grounding {(trust.score * 100).toFixed(0)}% · {trust.developmentCount} development(s) ·{" "}
            {trust.uncertainCount} uncertain
          </span>
        </div>
        <p className="font-mono text-xs leading-relaxed">{trust.verdict}</p>
        {run.gate.findings.length > 0 && (
          <details className="mt-3" open={!trust.auditPass}>
            <summary className="mono-label cursor-pointer">
              {run.gate.findings.length} finding(s)
            </summary>
            <ul className="mt-2 space-y-1">
              {run.gate.findings.map((f, i) => (
                <li key={i} className="font-mono text-[11px] leading-relaxed text-[var(--color-ink-soft)]">
                  <span className="text-[var(--color-stamp)]">{f.kind}</span>
                  {f.field ? ` · ${f.field}` : ""} — {f.detail}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="mt-4 border border-[var(--color-rule)] px-5 py-4">
        <h2 className="mono-label mb-3">Browser verification — Kane CLI, real Chrome</h2>
        {kane ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <Stamp ok={kane.status === "passed"}>kane {kane.status}</Stamp>
              <span className="font-mono text-xs text-[var(--color-ink-soft)]">
                {kane.durationSec}s
                {typeof kane.credits === "number" ? ` · ${kane.credits} credits` : ""}
                {kane.repairs ? ` · after ${kane.repairs} repair(s)` : ""}
                {` · verified ${new Date(kane.verifiedAt).toISOString().slice(0, 16).replace("T", " ")}Z`}
              </span>
            </div>
            <p className="text-sm leading-relaxed">{kane.summary}</p>
            {kane.policy && (
              <p className="mt-2 font-mono text-[11px] text-[var(--color-ink-soft)]">
                evidence policy {kane.policy.result}
                {kane.policy.failedGates.length > 0 ? ` — failed: ${kane.policy.failedGates.join(", ")}` : ""}
              </p>
            )}
            {kane.testUrl && (
              <p className="mt-2 font-mono text-[11px]">
                <a className="underline decoration-dotted" href={kane.testUrl} target="_blank" rel="noreferrer">
                  watch the verification run
                </a>
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-[var(--color-ink-soft)]">
            This run was not browser-verified. The source audit above still
            stands; what no one checked is whether the rendered document
            shows it all correctly.
          </p>
        )}
      </section>

      <section className="mt-4 border border-[var(--color-rule)] px-5 py-4">
        <h2 className="mono-label mb-2">Tamper-evident receipt</h2>
        <Row label="status">
          {trust.receiptStatus === "match" && (
            <span style={{ color: "var(--color-verified)" }} className="font-mono text-xs">
              match — contents unchanged since sealing
            </span>
          )}
          {trust.receiptStatus === "mismatch" && (
            <span style={{ color: "var(--color-stamp)" }} className="font-mono text-xs">
              mismatch — contents may have been edited after sealing; treat as unverified
            </span>
          )}
          {trust.receiptStatus === "unavailable" && (
            <span className="font-mono text-xs text-[var(--color-ink-soft)]">no receipt stored</span>
          )}
        </Row>
        {run.receipt && (
          <Row label="sha256">
            <span className="font-mono text-[11px] break-all">{run.receipt}</span>
          </Row>
        )}
        <Row label="as of">{trust.asOf}</Row>
        {trust.recheckBy && (
          <Row label="recheck by">
            {trust.recheckBy} — the newest cited source ages out of the sweep window after this date
          </Row>
        )}
      </section>

      <section className="mt-4 border border-[var(--color-rule)] px-5 py-4">
        <h2 className="mono-label mb-2">Freshness — computed, not asserted</h2>
        <p className="mb-3 font-mono text-[11px] text-[var(--color-ink-soft)]">
          fresh {trust.freshnessBands.fresh} · aging {trust.freshnessBands.aging} · stale{" "}
          {trust.freshnessBands.stale} · undated {trust.freshnessBands.undated}
        </p>
        {run.briefing.keyDevelopments.map((d, i) => {
          const f = freshnessByHeadline.get(d.headline);
          return (
            <Row key={i} label={f?.band ?? "undated"}>
              <span className="font-medium">{d.headline}</span>
              {f?.newestPublished && (
                <span className="block font-mono text-[11px] text-[var(--color-ink-soft)]">
                  newest source {f.newestPublished}
                  {f.recheckBy ? ` · recheck by ${f.recheckBy}` : ""}
                </span>
              )}
            </Row>
          );
        })}
      </section>

      <section className="mt-4 border border-[var(--color-rule)] px-5 py-4">
        <h2 className="mono-label mb-2">
          Sealed sources — {trust.citedSourceCount}/{trust.sourceCount} cited
        </h2>
        <ol className="list-decimal space-y-2 pl-5">
          {run.sources.map((url, i) => {
            const meta = metaByUrl.get(url);
            return (
              <li key={i} className="text-sm leading-relaxed">
                <a className="underline decoration-dotted break-all" href={url} target="_blank" rel="noreferrer">
                  {meta?.title || url}
                </a>
                <span className="block font-mono text-[11px] text-[var(--color-ink-soft)]">
                  {meta?.published ? `published ${meta.published}` : "undated"} · {url}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      {run.uncertain.length > 0 && (
        <section className="mt-4 border border-[var(--color-uncertain)] px-5 py-4">
          <h2 className="mono-label mb-2" style={{ color: "var(--color-uncertain)" }}>
            Set aside as uncertain — not established fact
          </h2>
          {run.uncertain.map((d, i) => (
            <Row key={i} label={`item ${i + 1}`}>
              <span className="font-medium">{d.headline}</span>
              <span className="block text-[var(--color-ink-soft)]">{d.summary}</span>
            </Row>
          ))}
        </section>
      )}

      {trust.warnings.length > 0 && (
        <section className="mt-4 border border-[var(--color-stamp)] px-5 py-4">
          <h2 className="mono-label mb-2" style={{ color: "var(--color-stamp)" }}>Warnings</h2>
          {trust.warnings.map((w, i) => (
            <p key={i} className="font-mono text-xs leading-relaxed text-[var(--color-stamp)]">
              ⚠ {w}
            </p>
          ))}
        </section>
      )}
    </main>
  );
}
