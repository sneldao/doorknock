"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { MeetingWorkspace, type WorkspaceHandle } from "./meeting-workspace";
import type { LivingMeeting } from "@/lib/living-brief";
import { ConvexProvider, ConvexReactClient, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { AskBrief } from "./ask-brief";
import { MeetingIntake } from "./meeting-intake";
import type { Briefing, BriefRequest, Development, DevelopmentFreshness, GateVerdict, KaneVerdict, RunEvent, SourceMeta } from "@/lib/types";
import type { RunSummary } from "@/lib/runs";

const LivingBrief = dynamic(() => import("./living-brief"), {
  ssr: false,
  loading: () => <p role="status">Opening living brief…</p>,
});

type Trust = ReturnType<typeof import("@/lib/brief-answers").trustSummary>;
type Phase = "form" | "running" | "brief";

const KINDS = [
  { value: "sales", label: "Sales call" },
  { value: "partnership", label: "Partnership discussion" },
  { value: "investor", label: "Investor meeting" },
  { value: "bizdev", label: "Business development" },
  { value: "general", label: "General meeting" },
];

export default function Page() {
  // The default surface is the meeting workspace; the research flow is a
  // secondary pane. Deep links (?run=…, ?research=1) open research directly —
  // detected in the mount effect so SSR and the first client render agree.
  const [mode, setMode] = useState<"desk" | "research">("desk");
  const wsHandle = useRef<WorkspaceHandle | null>(null);
  const [living, setLiving] = useState<{ draft: LivingMeeting | null; dirty: boolean } | null>(null);
  const [importConfirm, setImportConfirm] = useState(false);
  const [phase, setPhase] = useState<Phase>("form");
  const [subject, setSubject] = useState("");
  const [meetingAt, setMeetingAt] = useState("");
  const [kind, setKind] = useState("general");
  const [notes, setNotes] = useState("");
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [uncertain, setUncertain] = useState<Development[]>([]);
  const [gate, setGate] = useState<GateVerdict | null>(null);
  const [sources, setSources] = useState<string[]>([]);
  const [sourceMeta, setSourceMeta] = useState<SourceMeta[]>([]);
  const [freshness, setFreshness] = useState<DevelopmentFreshness[]>([]);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [trust, setTrust] = useState<Trust | null>(null);
  const [canVerify, setCanVerify] = useState(false);
  const [runId, setRunId] = useState<string | null>(null);
  const [verifyEvents, setVerifyEvents] = useState<RunEvent[]>([]);
  const [verifying, setVerifying] = useState(false);
  const [kaneVerdict, setKaneVerdict] = useState<KaneVerdict | null>(null);
  const [kaneTestUrl, setKaneTestUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<{ id: string; email: string } | null>(null);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [realtime, setRealtime] = useState(false);
  const runIdRef = useRef(0);

  // Optional session + whether the Convex realtime desk is usable.
  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        setAuthEnabled(!!j?.enabled);
        setAuthUser(j?.user ?? null);
        setRealtime(!!j?.realtime);
      })
      .catch(() => {});
  }, []);

  // Re-open a stored brief at /?run=<id> — the stable URL Kane audits.
  // The deep-link hash (#talk, #ask…) survives the async load.
  useEffect(() => {
    // Deferred so SSR and the first client render agree (hydration).
    const t = setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const id = params.get("run");
      if (id || params.get("research") === "1") setMode("research");
      else if (params.get("living") === "1") setLiving({ draft: null, dirty: false });
      if (id) void loadRun(id);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  async function readSSE(
    body: ReadableStream<Uint8Array>,
    myRun: number,
    onEvent: (ev: RunEvent) => boolean | void,
  ): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (runIdRef.current !== myRun) return;
      buf += decoder.decode(value, { stream: true });
      const frames = buf.split("\n\n");
      buf = frames.pop() ?? "";
      for (const frame of frames) {
        const dataLine = frame.split("\n").find((l) => l.startsWith("data: "));
        if (!dataLine) continue;
        const ev = JSON.parse(dataLine.slice(6)) as RunEvent;
        if (onEvent(ev) === false) return;
      }
    }
  }

  /** The one path that opens a brief — initial ?run, library rows, the
   *  sample, and Kane repairs all land here. `repaired` keeps the Kane
   *  verdict and verify feed visible across a FIXER re-filing. */
  async function loadRun(id: string, repaired = false) {
    const myRun = ++runIdRef.current;
    try {
      const r = await fetch(`/api/runs/${encodeURIComponent(id)}`);
      if (runIdRef.current !== myRun) return;
      if (!r.ok) {
        setError(
          r.status === 404
            ? "Brief unavailable. It may have expired or require sign-in."
            : r.status === 503
              ? "Brief storage is not configured on this desk."
              : `Could not load that brief (${r.status}).`,
        );
        return;
      }
      const j = await r.json();
      if (runIdRef.current !== myRun) return;
      if (!j?.briefing || !j?.gate) {
        setError("Brief unavailable. It may have expired or require sign-in.");
        return;
      }
      setBriefing(j.briefing);
      setUncertain(j.uncertain ?? []);
      setGate(j.gate);
      setSources(j.sources ?? []);
      setSourceMeta(j.sourceMeta ?? []);
      setFreshness(j.freshness ?? []);
      setReceipt(j.receipt ?? null);
      setTrust(j.trust ?? null);
      setCanVerify(!!j.canVerify);
      setRunId(j.id ?? id);
      if (!repaired) {
        // A run that was verified earlier carries its verdict with it —
        // reloading the brief must not pretend it was never checked.
        if (j.kane) {
          setKaneVerdict(j.kane);
          setKaneTestUrl(j.kane.testUrl ?? null);
        } else {
          setKaneVerdict(null);
          setKaneTestUrl(null);
        }
        setVerifyEvents([]);
        setEvents([]);
      }
      setVerifying(false);
      setError(null);
      setPhase("brief");
      history.replaceState(null, "", `/?run=${encodeURIComponent(id)}${window.location.hash}`);
      if (!window.location.hash) window.scrollTo(0, 0);
    } catch {
      if (runIdRef.current === myRun) setError("Could not load that brief.");
    }
  }

  // Deep links (?run=<id>#ask, #talk…): the brief loads async, so scroll
  // after render. No hash means land at the top, not the document foot.
  useEffect(() => {
    if (phase !== "brief" || !briefing) return;
    const hash = window.location.hash.slice(1);
    if (!hash) {
      window.scrollTo(0, 0);
      return;
    }
    const el = document.getElementById(hash);
    if (el) el.scrollIntoView({ block: "start" });
  }, [phase, briefing]);

  function backToDesk() {
    runIdRef.current++;
    setPhase("form");
    setBriefing(null);
    setUncertain([]);
    setGate(null);
    setSources([]);
    setSourceMeta([]);
    setFreshness([]);
    setReceipt(null);
    setTrust(null);
    setCanVerify(false);
    setRunId(null);
    setVerifyEvents([]);
    setKaneVerdict(null);
    setKaneTestUrl(null);
    setVerifying(false);
    setError(null);
    setEvents([]);
    setImportConfirm(false);
    history.replaceState(null, "", "/");
    window.scrollTo(0, 0);
    setMode("desk");
  }

  // Deliberate workspace action — opens the research form with only the three
  // reviewed fields. No notes, people or evidence ever leave the workspace.
  function openResearch(req: { subject: string; meetingAt: string; kind: string }) {
    backToDesk();
    const kind = KINDS.some((k) => k.value === req.kind) ? (req.kind as BriefRequest["kind"]) : "general";
    applyDraft({ subject: req.subject, meetingAt: req.meetingAt, kind });
    setMode("research");
    history.replaceState(null, "", "/?research=1");
    window.scrollTo(0, 0);
  }

  function useInMeeting() {
    const h = wsHandle.current;
    if (!h || !briefing) return;
    // loadRun does not return the request — seed a new draft from the brief
    // itself rather than trusting whatever the form fields happen to hold.
    const added = h.importBrief({
      // only a passing gate seeds open questions and the living layout —
      // repaired/failed briefs keep the audited rows but no advisory extras
      briefing: gate?.pass ? briefing : { ...briefing, openQuestions: [], livingLayout: undefined, tablePlan: undefined },
      sources,
      subject: briefing.masthead,
      meetingAt: "",
      kind: "general",
    });
    if (added > 0 || h.current()) {
      setImportConfirm(false);
      setMode("desk");
      history.replaceState(null, "", "/");
      window.scrollTo(0, 0);
    }
  }

  function applyDraft(draft: Partial<BriefRequest>) {
    // Unparsed fields are cleared so a stale value can't ride along into a
    // different meeting.
    setSubject(draft.subject ?? "");
    setMeetingAt(draft.meetingAt ?? "");
    setKind(draft.kind ?? "general");
    setNotes(draft.notes ?? "");
  }

  async function knock(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !meetingAt) return;
    const myRun = ++runIdRef.current;
    setPhase("running");
    setEvents([]);
    setError(null);
    setBriefing(null);
    setUncertain([]);
    setGate(null);
    setSources([]);
    setFreshness([]);
    setReceipt(null);
    setTrust(null);
    setCanVerify(false);
    setKaneVerdict(null);
    setKaneTestUrl(null);
    setVerifyEvents([]);

    try {
      const res = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: subject.trim(),
          meetingAt,
          kind,
          notes: notes.trim(),
          requireSignIn: Boolean(authUser),
        }),
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(j?.error ?? `The desk refused the run (${res.status}).`);
      }
      let finished = false;
      await readSSE(res.body, myRun, (ev) => {
        setEvents((prev) => [...prev, ev]);
        if (ev.type === "sources") setSources(ev.urls);
        if (ev.type === "done") {
          finished = true;
          setBriefing(ev.briefing);
          setUncertain(ev.uncertain ?? []);
          setGate(ev.gate);
          setSources(ev.sources ?? []);
          setSourceMeta(ev.sourceMeta ?? []);
          setFreshness(ev.freshness ?? []);
          setReceipt(ev.receipt ?? null);
          setTrust(ev.trust ?? null);
          setCanVerify(!!ev.canVerify);
          setRunId(ev.runId ?? null);
          setKaneVerdict(null);
          setKaneTestUrl(null);
          setVerifyEvents([]);
          setPhase("brief");
          if (ev.runId) {
            history.replaceState(null, "", `/?run=${encodeURIComponent(ev.runId)}`);
          }
          if (ev.autoVerify && ev.canVerify && ev.runId) void verifyWithKane(ev.runId);
          return false;
        }
        if (ev.type === "error") {
          finished = true;
          setError(ev.message);
          setPhase("form");
          return false;
        }
      });
      if (runIdRef.current === myRun && !finished) {
        setError("The stream ended before a brief was filed.");
        setPhase("form");
      }
    } catch (err) {
      if (runIdRef.current === myRun) {
        setError(err instanceof Error ? err.message : "Something went wrong.");
        setPhase("form");
      }
    }
  }

  async function verifyWithKane(targetRunId?: string) {
    const id = targetRunId ?? runId;
    if (!id || verifying) return;
    const myRun = runIdRef.current;
    setVerifying(true);
    setVerifyEvents([]);
    setKaneVerdict(null);
    setKaneTestUrl(null);
    setError(null);
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: id, repair: true }),
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(j?.error ?? `Verification refused (${res.status}).`);
      }
      await readSSE(res.body, myRun, (ev) => {
        setVerifyEvents((prev) => [...prev, ev]);
        if (ev.type === "verifyDone") {
          setVerifying(false);
          setKaneVerdict(ev.verdict);
          setKaneTestUrl(ev.verdict.testUrl ?? null);
          if (ev.runId !== id) void loadRun(ev.runId, true);
          return false;
        }
        if (ev.type === "error") {
          setError(ev.message);
          return false;
        }
      });
    } catch (err) {
      if (runIdRef.current === myRun)
        setError(err instanceof Error ? err.message : "Verification failed to start.");
    } finally {
      if (runIdRef.current === myRun) setVerifying(false);
    }
  }

  const searchEvents = events.filter(
    (e): e is Extract<RunEvent, { type: "search" }> => e.type === "search",
  );
  const gatewayVerdict = [...events].reverse().find(
    (e): e is Extract<RunEvent, { type: "gatewayGate" }> => e.type === "gatewayGate",
  )?.verdict;
  const mismatched = trust?.receiptStatus === "mismatch";
  const isSample = runId === "sample";

  // Living brief: the workspace stays mounted (hidden) so its draft and
  // handle survive; applyLiving commits the snapshot back on close/save.
  function closeLiving(doc: LivingMeeting | null) {
    if (doc) {
      // reject would mean a different draft is open in the editor — keep the
      // living view up rather than silently dropping the user's edits
      if (!wsHandle.current?.applyLiving(doc)) return;
    }
    setLiving(null);
    history.replaceState(null, "", "/");
    window.scrollTo(0, 0);
  }
  async function saveLiving(m: LivingMeeting): Promise<boolean> {
    if (!wsHandle.current?.applyLiving(m)) return false;
    return wsHandle.current.saveLiving();
  }

  return (
    <div className={`mx-auto px-5 ${living ? "max-w-[1080px]" : "max-w-3xl"}`}>
      {/* slim ruled masthead */}
      <div className="telex-bar sticky top-0 z-10 no-print">
        <div className="flex items-center justify-between gap-3 py-2">
          {living ? (
            <span className="flex items-center gap-2">
              <DoorMark />
              <span className="font-masthead text-xl font-semibold leading-none">Doorknock</span>
            </span>
          ) : (
            <Link
              href="/"
              onClick={backToDesk}
              className="flex items-center gap-2"
              aria-label="Doorknock home"
            >
              <DoorMark />
              <span className="font-masthead text-xl font-semibold leading-none">Doorknock</span>
            </Link>
          )}
          {mode === "research" && !living && (
            <span className="mono-label hidden sm:block">Meeting intelligence</span>
          )}
          <span className="shrink-0 font-mono text-[11px] text-[var(--color-ink-soft)]">
            {authEnabled ? (
              authUser ? (
                <>
                  <span className="hidden sm:inline">{authUser.email} · </span>
                  <a className="underline decoration-dotted" href="/sign-out">
                    Sign out
                  </a>
                </>
              ) : (
                <a className="underline decoration-dotted" href="/sign-in">
                  Sign in
                </a>
              )
            ) : mode === "research" ? (
              "Guest desk"
            ) : null}
          </span>
        </div>
      </div>

      {/* Persistent workspace mount — hidden, never unmounted, while
          researching or living */}
      <div hidden={mode !== "desk" || !!living}>
        <MeetingWorkspace
          onResearch={openResearch}
          onLiving={(draft, dirty) => setLiving({ draft: (draft as LivingMeeting | null) ?? null, dirty })}
          handleRef={wsHandle}
        />
      </div>

      {living && mode === "desk" && (
        <LivingBrief
          initial={living.draft}
          initialDirty={living.dirty}
          storageLabel="this browser profile · visible to anyone using it"
          onClose={closeLiving}
          onSave={saveLiving}
        />
      )}

      {mode === "research" && (<>

      {phase === "form" && (
        <header className="pt-10 pb-8">
          <h1 className="font-masthead text-5xl sm:text-6xl leading-[0.95] font-semibold">
            Read the room
            <br />
            <em className="text-[var(--color-verified)]">before you walk in.</em>
          </h1>
          <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-[var(--color-ink-soft)]">
            Turn a meeting into a source-backed brief. Ask follow-up questions
            without running the research again.
          </p>
          <p className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="knock !bg-[var(--color-stamp)] hover:!bg-[var(--color-ink)]"
              onClick={() => void loadRun("sample")}
            >
              Explore a sample brief
            </button>
            <button
              type="button"
              className="underline decoration-dotted font-mono text-[11px] text-[var(--color-ink-soft)]"
              onClick={backToDesk}
            >
              Back to meeting desk
            </button>
          </p>
        </header>
      )}

      {phase !== "form" && (
        <header className="pt-8 pb-5">
          <p className="mono-label">
            {phase === "running"
              ? `Preparing · ${subject}`
              : isSample
                ? `Archived sample · ${shortDay(trust?.asOf ?? "2026-11-30")}`
                : "Filed brief"}
          </p>
          {phase === "brief" && briefing && (
            <h1 className="font-masthead mt-1 text-3xl font-semibold no-print">
              {briefing.masthead}
            </h1>
          )}
        </header>
      )}

      {error && (
        <p
          role="alert"
          className="border-l-[3px] border-[var(--color-stamp)] pl-3 font-mono text-xs text-[var(--color-stamp)]"
        >
          {error}
        </p>
      )}

      {/* form */}
      {phase === "form" && (
        <form onSubmit={knock} className="no-print pt-2 pb-14">
          <div className="grid gap-5 sm:grid-cols-2">
            <MeetingIntake onApply={applyDraft} />
            <div className="sm:col-span-2">
              <hr className="doc-rule" />
              <p className="mono-label mt-3">Meeting details</p>
            </div>
            <label className="sm:col-span-2">
              <span className="mono-label">Who are you meeting? — company or person</span>
              <input
                className="field mt-2"
                placeholder="e.g. Meredith Whittaker · Signal Foundation"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                minLength={2}
                maxLength={120}
                required
              />
            </label>
            <label>
              <span className="mono-label">Meeting time (your local time)</span>
              <input
                className="field mt-2"
                type="datetime-local"
                value={meetingAt}
                onChange={(e) => setMeetingAt(e.target.value)}
                required
              />
            </label>
            <label>
              <span className="mono-label">Meeting type</span>
              <select
                className="field mt-2"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                {KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="sm:col-span-2">
              <span className="mono-label">Anything the crew should know? (optional)</span>
              <textarea
                className="field mt-2"
                rows={2}
                placeholder="e.g. first meeting; we're pitching payments infrastructure"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={600}
              />
            </label>
          </div>
          {!authUser && (
            <p className="mt-4 font-mono text-[11px] leading-relaxed text-[var(--color-ink-soft)]">
              Guest briefs appear on the public desk. Leave out confidential details.
              {authEnabled && (
                <>
                  {" "}
                  <a className="underline decoration-dotted" href="/sign-in">
                    Sign in to file privately
                  </a>
                </>
              )}
            </p>
          )}
          <button className="knock mt-6" type="submit">
            Knock
          </button>
        </form>
      )}

      {/* desk library */}
      {phase === "form" && <DeskLibrary realtime={realtime} onSelect={(id) => void loadRun(id)} />}

      {/* live run */}
      {phase === "running" && (
        <section className="no-print pt-2 pb-16">
          <p className="mono-label mb-1">
            Run in progress <span className="caret-blink">▌</span>
          </p>
          <div className="mt-4">
            {events.map((ev, i) => (
              <FeedRow key={i} ev={ev} />
            ))}
          </div>
        </section>
      )}

      {/* briefing */}
      {phase === "brief" && briefing && gate && (
        <>
          <section className="no-print pt-2">
            <div className="flex flex-wrap items-center gap-3">
              {mismatched ? (
                <span className="stamp">Contents changed — receipt mismatch</span>
              ) : (
                <span className={`stamp ${gate.pass ? "stamp-pass" : ""}`}>
                  {gate.pass
                    ? "Source audit passed"
                    : gate.verdictLine.startsWith("REPAIRED")
                      ? "Repaired"
                      : "Review needed"}{" "}
                  · grounding {(gate.score * 100).toFixed(0)}%
                </span>
              )}
              {gatewayVerdict && (
                <span className={`stamp ${gatewayVerdict.pass ? "stamp-pass" : ""}`}>
                  gateway · {gatewayVerdict.verdict}
                </span>
              )}
              {kaneVerdict && (
                <span className={`stamp ${kaneVerdict.status === "passed" ? "stamp-pass" : ""}`}>
                  kane · {kaneVerdict.status}
                  {kaneVerdict.policy ? ` · policy ${kaneVerdict.policy.result}` : ""}
                </span>
              )}
              <span className="mono-label">
                {sources.length} sources
                {searchEvents.length > 0 ? ` · ${searchEvents.length} sweep queries` : ""}
              </span>
              <div className="ml-auto flex flex-wrap gap-3">
                {runId && canVerify && (
                  <button
                    className="knock !py-2 !px-4 !text-[11px]"
                    onClick={() => void verifyWithKane(runId)}
                    disabled={verifying}
                  >
                    {verifying ? "Kane is watching…" : kaneVerdict ? "Re-verify" : "Verify in a browser"}
                  </button>
                )}
                <button className="knock !py-2 !px-4 !text-[11px]" onClick={() => window.print()}>
                  Print brief
                </button>
                {!mismatched && (
                  <button
                    className="knock !py-2 !px-4 !text-[11px]"
                    onClick={() => setImportConfirm(true)}
                  >
                    Use in meeting
                  </button>
                )}
                <button className="knock !py-2 !px-4 !text-[11px]" onClick={backToDesk}>
                  Back to meeting desk
                </button>
              </div>
            </div>

            {importConfirm && (
              <div className="mt-3 flex flex-wrap items-center gap-3 border border-[var(--color-rule)] px-4 py-3">
                <p className="font-mono text-[11px] text-[var(--color-ink-soft)]">
                  Add retained, cited developments to a meeting draft as
                  review-needed evidence? A new draft also picks up the
                  brief&rsquo;s open questions and its suggested living-brief
                  layout. Imported material is saved in this
                  browser profile only — visible to anyone using this profile,
                  not scoped to your account. Your workspace notes are never touched.
                </p>
                <button className="knock !py-2 !px-4 !text-[11px]" onClick={useInMeeting}>
                  Add to meeting
                </button>
                <button
                  className="underline decoration-dotted font-mono text-[11px] text-[var(--color-ink-soft)]"
                  onClick={() => setImportConfirm(false)}
                >
                  Cancel
                </button>
              </div>
            )}

            {trust && (
              <div className="mt-4 border border-[var(--color-rule)] px-4 py-3">
                <p className="font-mono text-[11px] text-[var(--color-ink-soft)]">
                  {trust.citedSourceCount}/{trust.sourceCount} sealed sources cited
                  {trust.uncertainCount > 0 ? ` · ${trust.uncertainCount} uncertain` : " · none uncertain"}
                  {` · receipt ${trust.receiptStatus}`}
                  {runId && (
                    <>
                      {" · "}
                      <a
                        className="underline decoration-dotted"
                        href={`/evidence/${encodeURIComponent(runId)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        evidence record
                      </a>
                    </>
                  )}
                </p>
                <details className="mt-1">
                  <summary className="mono-label cursor-pointer">Evidence check</summary>
                  <div className="mt-2 font-mono text-[11px] leading-relaxed text-[var(--color-ink-soft)]">
                    <p>
                      as of {trust.asOf} · audit {trust.auditPass ? "passed" : "failed"} (
                      {trust.verdict}) · {trust.findingCount} finding(s) · recheck by{" "}
                      {trust.recheckBy ?? "n/a"}
                    </p>
                    <p>
                      freshness — fresh {trust.freshnessBands.fresh} · aging{" "}
                      {trust.freshnessBands.aging} · stale {trust.freshnessBands.stale} · undated{" "}
                      {trust.freshnessBands.undated}
                    </p>
                    {trust.warnings.map((w, i) => (
                      <p key={i} className="text-[var(--color-stamp)]">⚠ {w}</p>
                    ))}
                  </div>
                </details>
              </div>
            )}

            {(verifying || verifyEvents.length > 0) && (
              <div className="no-print mt-4 border border-[var(--color-rule)] px-4 py-3">
                <p className="mono-label mb-2">
                  Kane CLI — real-browser verification
                  {kaneVerdict ? ` · ${kaneVerdict.status} in ${kaneVerdict.durationSec}s` : ""}
                </p>
                <div>
                  {verifyEvents.map((ev, i) => (
                    <FeedRow key={i} ev={ev} />
                  ))}
                </div>
                {kaneVerdict && (
                  <p className="mt-2 font-mono text-xs text-[var(--color-ink-soft)]">
                    {kaneVerdict.summary}
                    {kaneVerdict.policy && kaneVerdict.policy.result !== "pass" && (
                      <>
                        {" · policy "}
                        {kaneVerdict.policy.result}
                        {kaneVerdict.policy.failedGates.length > 0 &&
                          ` (${kaneVerdict.policy.failedGates.join(", ")})`}
                      </>
                    )}
                    {kaneTestUrl && (
                      <>
                        {" · "}
                        <a className="underline decoration-dotted" href={kaneTestUrl} target="_blank" rel="noreferrer">
                          watch the run
                        </a>
                      </>
                    )}
                  </p>
                )}
              </div>
            )}
          </section>

          {mismatched && (
            <p className="mt-4 border-l-[3px] border-[var(--color-stamp)] pl-3 font-mono text-xs text-[var(--color-stamp)]">
              ⚠ Contents changed since this brief was filed — the run receipt no longer matches the stored
              document. Treat the text below as unverified.
            </p>
          )}

          {runId && <AskBrief key={runId} runId={runId} />}

          <BriefDoc
            briefing={briefing}
            uncertain={uncertain}
            sources={sources}
            sourceMeta={sourceMeta}
            freshness={freshness}
            receipt={receipt}
            kane={kaneVerdict}
            kaneTestUrl={kaneTestUrl}
            asOf={trust?.asOf ?? null}
            archived={isSample}
          />

          <section className="no-print pb-16">
            {searchEvents.length > 0 && (
              <details className="mt-6">
                <summary className="mono-label cursor-pointer">
                  Research trail — {searchEvents.length} queries, {sources.length} sources
                </summary>
                <div className="mt-3">
                  {searchEvents.map((ev, i) => (
                    <div key={i} className="tavily-chip mb-2">
                      [{ev.topic === "news" ? `news ≤${ev.days}d` : "background"}] {ev.query} · {ev.hits} hits
                    </div>
                  ))}
                </div>
              </details>
            )}
          </section>
        </>
      )}

      <footer className="no-print border-t border-[var(--color-rule)] py-5">
        <p className="mono-label">Doorknock — meeting intelligence · source-traced or not at all</p>
      </footer>
      </>)}
    </div>
  );
}

/** Small inline door + knob mark for the masthead. */
function DoorMark() {
  return (
    <svg width="17" height="22" viewBox="0 0 17 22" aria-hidden="true">
      <rect x="1" y="1.5" width="15" height="19" fill="none" stroke="var(--color-ink)" strokeWidth="1.6" />
      <rect x="4" y="4.5" width="9" height="5.5" fill="none" stroke="var(--color-ink)" strokeWidth="1" />
      <rect x="4" y="12" width="9" height="5.5" fill="none" stroke="var(--color-ink)" strokeWidth="1" />
      <circle cx="12.4" cy="11" r="1.4" fill="var(--color-stamp)" />
    </svg>
  );
}

function FeedRow({ ev }: { ev: RunEvent }) {
  if (ev.type === "stage") {
    return (
      <div className="feed-row">
        <span className="agent-tag">{ev.agent}</span>
        <span className="font-mono text-xs">
          {ev.stage}
          {ev.note ? <span className="text-[var(--color-ink-soft)]"> — {ev.note}</span> : null}
        </span>
      </div>
    );
  }
  if (ev.type === "search") {
    return (
      <div className="feed-row">
        <span className="agent-tag">SCOUT</span>
        <span className="tavily-chip">
          [{ev.topic === "news" ? `news ≤${ev.days}d` : "background"}] {ev.query} → {ev.hits} hits
        </span>
      </div>
    );
  }
  if (ev.type === "gate") {
    return (
      <div className="feed-row">
        <span className="agent-tag">AUDITOR</span>
        <span className={`font-mono text-xs ${ev.verdict.pass ? "text-[var(--color-verified)]" : "text-[var(--color-stamp)]"}`}>
          {ev.verdict.verdictLine}
        </span>
      </div>
    );
  }
  if (ev.type === "gatewayGate") {
    return (
      <div className="feed-row">
        <span className="agent-tag">GATEWAY</span>
        <span className={`font-mono text-xs ${ev.verdict.pass ? "text-[var(--color-verified)]" : "text-[var(--color-stamp)]"}`}>
          grounding gate — {ev.verdict.verdict}
          {ev.verdict.reason ? ` — ${ev.verdict.reason}` : ""}
        </span>
      </div>
    );
  }
  if (ev.type === "sources") {
    return (
      <div className="feed-row">
        <span className="agent-tag">AUDITOR</span>
        <span className="font-mono text-xs text-[var(--color-ink-soft)]">
          source transcript sealed — {ev.urls.length} URLs recorded
        </span>
      </div>
    );
  }
  if (ev.type === "kane") {
    const ok = ev.verdict.status === "passed";
    return (
      <div className="feed-row">
        <span className="agent-tag">KANE</span>
        <span className={`font-mono text-xs ${ok ? "text-[var(--color-verified)]" : "text-[var(--color-stamp)]"}`}>
          attempt {ev.attempt} — {ev.verdict.status}
          {ev.verdict.policy ? ` · policy ${ev.verdict.policy.result}` : ""}
          {ev.verdict.oneLiner ? ` — ${ev.verdict.oneLiner}` : ` — ${ev.verdict.summary.slice(0, 160)}`}
        </span>
      </div>
    );
  }
  if (ev.type === "verifyDone") {
    return (
      <div className="feed-row">
        <span className="agent-tag">DESK</span>
        <span className="font-mono text-xs text-[var(--color-ink-soft)]">
          verification closed — {ev.repairs} repair{ev.repairs === 1 ? "" : "s"} used
        </span>
      </div>
    );
  }
  if (ev.type === "error") {
    return (
      <div className="feed-row">
        <span className="agent-tag">DESK</span>
        <span className="font-mono text-xs text-[var(--color-stamp)]">{ev.message}</span>
      </div>
    );
  }
  return null;
}

/** Desk library rows — shared by the Convex-realtime and fetch paths. */
function DeskLibraryRows({
  runs,
  onSelect,
}: {
  runs: RunSummary[];
  onSelect: (id: string) => void;
}) {
  if (runs.length === 0) return null;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <section className="no-print pb-16">
      <hr className="doc-rule-double" />
      <span className="mono-label">Desk library — upcoming meetings first</span>
      <div className="mt-3 grid gap-3">
        {runs.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onSelect(r.id)}
            className="dev-card text-left"
          >
            <p className="!text-[14.5px] font-semibold">
              {r.subject}
              <span className="ml-2 font-mono text-[11px] font-normal text-[var(--color-ink-soft)]">
                {formatMeetingAtLocal(r.meetingAt)} · {r.kind} · grounding {(r.score * 100).toFixed(0)}%
              </span>
              {r.recheckBy && r.recheckBy < today && (
                <span className="ml-2 font-mono text-[11px] font-normal text-[var(--color-stamp)]">
                  recheck due · was {r.recheckBy}
                </span>
              )}
            </p>
            <p className="!text-[13px] mt-1 text-[var(--color-ink-soft)]">{r.headline}</p>
          </button>
        ))}
      </div>
    </section>
  );
}

/** deskRevision is a public invalidation feed (runIds of anonymous
 *  briefs only); every change re-keys the fetch path below, which loads
 *  server-filtered summaries from /api/runs. */
function DeskLibraryLive({
  onSelect,
}: {
  onSelect: (id: string) => void;
}) {
  const docs = useQuery(api.runs.deskRevision, {});
  if (!docs) return null;
  return <DeskLibraryFetch key={docs.join(",")} onSelect={onSelect} />;
}

function DeskLibraryConvex({
  convexUrl,
  onSelect,
}: {
  convexUrl: string;
  onSelect: (id: string) => void;
}) {
  const client = useMemo(() => new ConvexReactClient(convexUrl), [convexUrl]);
  return (
    <ConvexProvider client={client}>
      <DeskLibraryLive onSelect={onSelect} />
    </ConvexProvider>
  );
}

function DeskLibraryFetch({
  onSelect,
}: {
  onSelect: (id: string) => void;
}) {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  useEffect(() => {
    fetch("/api/runs")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.runs) setRuns(j.runs);
      })
      .catch(() => {});
  }, []);
  return <DeskLibraryRows runs={runs} onSelect={onSelect} />;
}

/** Realtime over Convex only when the server says the keyed store is live;
 *  plain /api/runs fetch otherwise. Never blocks the sample path. */
function DeskLibrary({
  realtime,
  onSelect,
}: {
  realtime: boolean;
  onSelect: (id: string) => void;
}) {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (realtime && convexUrl) return <DeskLibraryConvex convexUrl={convexUrl} onSelect={onSelect} />;
  return <DeskLibraryFetch onSelect={onSelect} />;
}

function BriefDoc({
  briefing,
  uncertain,
  sources,
  sourceMeta,
  freshness,
  receipt,
  kane,
  kaneTestUrl,
  asOf,
  archived,
}: {
  briefing: Briefing;
  uncertain: Development[];
  sources: string[];
  sourceMeta: SourceMeta[];
  freshness: DevelopmentFreshness[];
  receipt: string | null;
  kane: KaneVerdict | null;
  kaneTestUrl: string | null;
  /** The run's own "as of" date — recency text is measured from it, never
   *  from today, so an archived brief can't masquerade as fresh. */
  asOf: string | null;
  archived: boolean;
}) {
  const asOfDate = asOf ?? new Date().toISOString().slice(0, 10);
  const stamped = archived
    ? `Archived sample · ${shortDay(asOfDate)}`
    : longDay(asOfDate);
  const metaByUrl = new Map(sourceMeta.map((m) => [m.url.trim().toLowerCase(), m]));
  const recencyOf = (url: string): string | null => {
    const m = metaByUrl.get(url.trim().toLowerCase());
    return m ? recencyLabel(m.published, asOfDate) : null;
  };
  const devRecency = (d: Development): string | null => {
    for (const u of d.sourceUrls) {
      const r = recencyOf(u);
      if (r) return r;
    }
    return null;
  };
  const freshnessByHeadline = new Map(freshness.map((f) => [f.headline, f]));
  const devFreshnessLabel = (d: Development): string | null => {
    const f = freshnessByHeadline.get(d.headline);
    return f ? f.label : devRecency(d);
  };
  const tldr = briefing.tldr ?? `${briefing.headline} ${briefing.discussionPoints[0] ?? ""}`.trim();
  const talkTrack = briefing.talkTrack ?? briefing.discussionPoints.slice(0, 3);
  return (
    <article className="brief-doc mt-6 mb-6 px-7 sm:px-10 py-9">
      <div className="flex flex-wrap justify-between items-baseline gap-2">
        <span className="mono-label">{briefing.masthead}</span>
        <span className="mono-label">{stamped}</span>
      </div>
      <hr className="doc-rule-double mt-3 mb-5" />
      <nav className="no-print mb-5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-[var(--color-ink-soft)]">
        <a className="underline decoration-dotted" href="#ask">Ask</a>
        <a className="underline decoration-dotted" href="#tldr">60-sec</a>
        <a className="underline decoration-dotted" href="#developments">Developments</a>
        <a className="underline decoration-dotted" href="#talk">Talk track</a>
        <a className="underline decoration-dotted" href="#discussion">Discussion</a>
        <a className="underline decoration-dotted" href="#questions">Questions</a>
        {uncertain.length > 0 && (
          <a className="underline decoration-dotted" href="#uncertain">Uncertain</a>
        )}
        <a className="underline decoration-dotted" href="#sources">Sources</a>
      </nav>
      <h2>{briefing.headline}</h2>
      <p className="mt-3">{briefing.situation}</p>

      <div id="tldr" className="mt-5 border-l-[3px] border-[var(--color-verified)] pl-4 scroll-mt-24">
        <span className="mono-label">60-second brief</span>
        <p className="mt-1 !text-[14.5px] font-medium leading-relaxed">{tldr}</p>
      </div>

      <hr className="doc-rule my-6" />
      <span id="developments" className="mono-label scroll-mt-24">Key developments — 30 days to {shortDay(asOfDate)}</span>
      <div className="mt-3 grid gap-3">
        {briefing.keyDevelopments.map((d, i) => {
          const recency = devFreshnessLabel(d);
          return (
            <div key={i} className="dev-card">
              <p className="!text-[14.5px] font-semibold">
                <span className="mr-1.5 font-mono text-[12px] text-[var(--color-ink-soft)]">{i + 1}.</span>
                {d.headline}
                {recency && (
                  <span className="ml-2 font-mono text-[11px] font-normal text-[var(--color-ink-soft)]">
                    · {recency}
                  </span>
                )}
              </p>
              <p className="!text-[13.5px] mt-1 text-[var(--color-ink-soft)]">{d.summary}</p>
              <p className="!text-[13px] mt-1 italic text-[var(--color-ink-soft)]">
                Why it matters: {d.whyItMatters}
              </p>
              <p className="mt-2 mb-1">
                {d.sourceUrls.map((u) => (
                  <a key={u} href={u} target="_blank" rel="noreferrer" className="mr-3">
                    {hostOf(u)}
                    {recencyOf(u) && <span className="font-mono text-[11px]"> · {recencyOf(u)}</span>}
                  </a>
                ))}
              </p>
            </div>
          );
        })}
      </div>

      {uncertain.length > 0 && (
        <>
          <hr className="doc-rule my-6" />
          <span id="uncertain" className="mono-label scroll-mt-24" style={{ color: "var(--color-uncertain)" }}>
            Uncertain — treat with caution (could not be source-traced)
          </span>
          <div className="mt-3 grid gap-3">
            {uncertain.map((d, i) => (
              <div key={i} className="dev-card uncertain">
                <p className="!text-[14.5px] font-semibold">{d.headline}</p>
                <p className="!text-[13.5px] mt-1 text-[var(--color-ink-soft)]">{d.summary}</p>
              </div>
            ))}
          </div>
        </>
      )}

      <hr className="doc-rule my-6" />
      <span id="talk" className="mono-label scroll-mt-24">Talk track — the first minute</span>
      <ol className="mt-2 list-decimal pl-5 text-[14px] leading-relaxed">
        {talkTrack.map((line, i) => (
          <li key={i} className="mb-1.5">{line}</li>
        ))}
      </ol>

      <hr className="doc-rule my-6" />
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <span id="discussion" className="mono-label scroll-mt-24">Discussion points</span>
          <ul className="mt-2 list-disc pl-4 text-[14px] leading-relaxed">
            {briefing.discussionPoints.map((p, i) => (
              <li key={i} className="mb-1.5">{p}</li>
            ))}
          </ul>
        </div>
        <div>
          <span id="questions" className="mono-label scroll-mt-24">Open questions</span>
          <ul className="mt-2 list-disc pl-4 text-[14px] leading-relaxed">
            {briefing.openQuestions.map((q, i) => (
              <li key={i} className="mb-1.5">{q}</li>
            ))}
          </ul>
        </div>
      </div>

      {kane && (
        <p className="mono-label mt-6">
          Browser-verified by Kane CLI — {kane.status} in {kane.durationSec}s
          {kane.policy ? ` · evidence policy ${kane.policy.result}` : ""}
          {kaneTestUrl && (
            <>
              {" · "}
              <a className="underline decoration-dotted" href={kaneTestUrl} target="_blank" rel="noreferrer">
                watch the run
              </a>
            </>
          )}
        </p>
      )}

      <hr className="doc-rule-double my-6" />
      <span id="sources" className="mono-label scroll-mt-24">Sources ({sources.length})</span>
      <ol className="mt-2 list-decimal pl-5 font-mono text-[10.5px] leading-relaxed text-[var(--color-ink-soft)]">
        {sources.map((u) => (
          <li key={u} className="mb-0.5 break-words">
            {hostOf(u)}
            {recencyOf(u) && <span> · {recencyOf(u)}</span>}
            {metaByUrl.get(u.trim().toLowerCase())?.title && (
              <span> — {metaByUrl.get(u.trim().toLowerCase())?.title}</span>
            )}
            {" — "}<a href={u} className="underline decoration-dotted break-all" target="_blank" rel="noreferrer">{u}</a>
          </li>
        ))}
      </ol>
      {receipt && (
        <p className="mono-label mt-4 break-all">
          run receipt sha256:{receipt.slice(0, 16)}… — tamper-evident hash; a seal, not a proof of truth
        </p>
      )}
    </article>
  );
}

/** "2026-11-20" / ISO -> "3d ago", measured from the run's as-of day. */
function recencyLabel(published: string | undefined, asOf: string): string | null {
  if (!published) return null;
  const t = new Date(published).getTime();
  const base = new Date(asOf).getTime();
  if (Number.isNaN(t) || Number.isNaN(base)) return null;
  const days = Math.max(0, Math.round((base - t) / 86400000));
  if (days <= 0) return "as of the brief date";
  if (days === 1) return "day before";
  if (days < 30) return `${days}d before filing`;
  return new Date(published).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function shortDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function longDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatMeetingAtLocal(meetingAt: string): string {
  const d = new Date(meetingAt);
  if (Number.isNaN(d.getTime())) return meetingAt;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function hostOf(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}
