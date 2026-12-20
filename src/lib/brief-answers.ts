import { normalizeUrl } from "./gate";
import { runReceipt } from "./receipt";
import type { StoredRun } from "./runs";
import type { Development, SourceMeta } from "./types";

// Follow-up answers over a sealed run — bounded extraction, not general AI.
// Every item quotes text already stored in the run; citations come only from
// sealed http(s) sources matched by normalized URL. A mismatched receipt
// means the stored brief may have been edited after sealing, so content is
// refused while audit/receipt status is still reported.

export type BriefSnapshot = Pick<
  StoredRun,
  "briefing" | "gate" | "uncertain" | "sources" | "sourceMeta" | "freshness" | "receipt" | "today"
>;

export type AnswerItem = {
  text: string;
  section: "tldr" | "talk" | "discussion" | "questions" | "uncertain" | "developments" | "sources";
  citations?: SourceMeta[];
  quote?: string;
};

export type Answer = {
  intent:
    | "summary"
    | "opening"
    | "questions"
    | "risks"
    | "developments"
    | "evidence"
    | "unsupported";
  title: string;
  items: AnswerItem[];
};

type ReceiptStatus = "match" | "mismatch" | "unavailable";

export function trustSummary(run: BriefSnapshot) {
  const { briefing, uncertain, gate, sources, sourceMeta, today, receipt, freshness } = run;
  const expected = runReceipt({
    briefing,
    uncertain,
    gate: gate.verdictLine,
    sources,
    sourceMeta,
    today,
  });
  const receiptStatus: ReceiptStatus = !receipt
    ? "unavailable"
    : receipt === expected
      ? "match"
      : "mismatch";

  const sealed = new Map(sources.map((u) => [normalizeUrl(u), u]));
  const cited = new Set<string>();
  for (const d of briefing.keyDevelopments) {
    for (const u of d.sourceUrls) {
      const n = normalizeUrl(u);
      const original = sealed.get(n);
      // Cited counts track only links an answer could actually hand out:
      // sealed and http(s).
      if (original && /^https?:\/\//i.test(original)) cited.add(n);
    }
  }

  // Freshness counts cover retained developments only, matched by headline —
  // a stored freshness row may belong to an item that failed audit.
  const byHeadline = new Map((freshness ?? []).map((f) => [f.headline, f]));
  const freshnessBands = { fresh: 0, aging: 0, stale: 0, undated: 0 };
  let recheckBy: string | null = null;
  for (const d of briefing.keyDevelopments) {
    const f = byHeadline.get(d.headline);
    freshnessBands[f?.band ?? "undated"]++;
    if (f?.recheckBy && (!recheckBy || f.recheckBy < recheckBy)) recheckBy = f.recheckBy;
  }

  const warnings: string[] = [];
  if (!receipt) warnings.push("No tamper-evident receipt is stored for this run.");
  else if (receiptStatus === "mismatch")
    warnings.push("Stored receipt does not match the brief contents — they may have been modified after sealing.");
  if (!gate.pass)
    warnings.push(`Grounding audit did not pass (${gate.verdictLine}); surviving text may come from a repaired draft.`);
  else if (gate.findings.length)
    warnings.push(`${gate.findings.length} audit finding(s) were recorded even though the gate passed.`);
  if (cited.size === 0) warnings.push("No retained development cites a sealed evidence link.");
  if (uncertain.length)
    warnings.push(`${uncertain.length} item(s) were set aside as uncertain; they are not established facts.`);

  return {
    auditPass: gate.pass,
    verdict: gate.verdictLine,
    score: gate.score,
    sourceCount: new Set(sources.map(normalizeUrl)).size,
    citedSourceCount: cited.size,
    developmentCount: briefing.keyDevelopments.length,
    uncertainCount: uncertain.length,
    findingCount: gate.findings.length,
    freshnessBands,
    recheckBy,
    receiptStatus,
    asOf: today,
    warnings,
  };
}

const STOPWORDS = new Set(
  `a an and are any as ask about at audit be behind brief can caveats certain changed change citation citations
   development developments did do does evidence first for from gist happened has have how i in is it
   least line lines link links main me meeting new news of on open opening opener overview please
   caveat caveats concern concerns could go wrong worried lead talktrack
   give send anything thing watch out or
   question questions receipt recap risk risks risky say second should show source sources summary support
   supports supported talk tell that the there them this to track uncertain uncertainties update updates
   us we what whats which with you your`.split(/\s+/),
);

function topicWords(q: string): string[] {
  const words = q.match(/[a-z0-9][a-z0-9'.-]*/g) ?? [];
  const out: string[] = [];
  for (const w of words) {
    const t = w.replace(/[.'-]+$/, "").replace(/'/g, "");
    if (t.length >= 3 && !STOPWORDS.has(t) && !/^\d+$/.test(t)) out.push(t);
  }
  return out;
}

function mentions(text: string, topics: string[]): boolean {
  const hay = ` ${text.toLowerCase()} `;
  return topics.some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(hay));
}

function classify(q: string): Answer["intent"] {
  if (/\b(audit|receipt|integrity|tamper)\b/.test(q)) return "evidence";
  if (/\b(evidence|sources?|citations?|links?|supports?|back(?:ing|ed)?)\b/.test(q)) return "evidence";
  if (/\b(ask|questions?)\b/.test(q)) return "questions";
  if (/\b(risks?|uncertain|uncertainties|least certain|caveats?|concerns?|could go wrong|watch out|worried)\b/.test(q))
    return "risks";
  if (/\b(open|opening|opener|say first|what should i say|talk ?track|first thing|lead with)\b/.test(q))
    return "opening";
  if (/\b(developments?|changed|what's new|whats new|news|happened|updates?)\b/.test(q)) return "developments";
  if (/\b(summary|summari[sz]e|overview|recap|60[- ]?second|tl;?dr|gist|brief)\b/.test(q)) return "summary";
  return "unsupported";
}

interface DevSelection {
  devs: Development[];
  problem?: string;
  ordinal?: number;
}

function selectDevelopments(run: BriefSnapshot, topics: string[], ordinal?: number): DevSelection {
  const all = run.briefing.keyDevelopments;
  if (ordinal !== undefined) {
    const d = all[ordinal - 1];
    return d
      ? { devs: [d], ordinal }
      : { devs: [], ordinal, problem: `Only ${all.length} retained development(s) exist — there is no development ${ordinal}.` };
  }
  if (topics.length) {
    const devs = all.filter((d) =>
      mentions(`${d.headline} ${d.summary} ${d.whyItMatters}`, topics),
    );
    return devs.length
      ? { devs }
      : { devs: [], problem: `No retained development mentions ${topics.map((t) => `"${t}"`).join(" or ")}.` };
  }
  return { devs: all };
}

function ordinalOf(q: string): number | undefined {
  const m =
    q.match(/\b(?:development|item|point|number)\s*#?\s*(\d+)\b/) ??
    q.match(/\b(\d+)(?:st|nd|rd|th)\b/);
  return m ? +m[1] : undefined;
}

export function answerBrief(
  run: BriefSnapshot,
  question: string,
  trust: ReturnType<typeof trustSummary> = trustSummary(run),
): Answer {
  const q = question.trim().toLowerCase().replace(/[‘’]/g, "'");
  const intent = classify(q);
  const { briefing } = run;

  const sealed = new Map(run.sources.map((u) => [normalizeUrl(u), u]));
  const metaByNorm = new Map(run.sourceMeta.map((m) => [normalizeUrl(m.url), m]));
  const citationsFor = (d: Development): SourceMeta[] => {
    const seen = new Set<string>();
    const out: SourceMeta[] = [];
    for (const u of d.sourceUrls) {
      const n = normalizeUrl(u);
      const original = sealed.get(n);
      if (!original || seen.has(n) || !/^https?:\/\//i.test(original)) continue;
      seen.add(n);
      const m = metaByNorm.get(n);
      out.push({ url: original, title: m?.title ?? original, published: m?.published });
    }
    return out;
  };
  const devItem = (d: Development, section: AnswerItem["section"]): AnswerItem => {
    const citations = citationsFor(d);
    return {
      text: `${d.headline} — ${d.summary}`,
      section,
      citations,
      // A verbatim quote is only supportable while it carries a sealed
      // citation — an uncited quote would be unverifiable by the reader.
      quote: citations.length ? d.evidenceQuote : undefined,
    };
  };

  const auditItem = (): AnswerItem => ({
    text:
      `Gate: ${trust.verdict} (score ${trust.score}). Receipt: ${trust.receiptStatus}. ` +
      `${trust.citedSourceCount}/${trust.sourceCount} sealed sources cited across ${trust.developmentCount} retained development(s); ` +
      `${trust.uncertainCount} uncertain item(s); ${trust.findingCount} finding(s). ` +
      `Recheck by ${trust.recheckBy ?? "n/a"} (as of ${trust.asOf}).` +
      (trust.warnings.length ? ` Warnings: ${trust.warnings.join(" ")}` : ""),
    section: "sources",
  });

  // Refuse sealed content when the receipt proves the stored brief changed;
  // only audit/receipt status itself is still safe to report. Never echo
  // the untrusted verdict line in the refusal.
  const wantsAudit = /\b(audit|receipt|integrity|tamper)\b/.test(q);
  if (trust.receiptStatus === "mismatch" && !wantsAudit) {
    return {
      intent,
      title: "Not shown — the stored receipt does not match this brief's contents",
      items: [],
    };
  }

  const topics = topicWords(q);
  const ordinal = ordinalOf(q);

  switch (intent) {
    case "summary": {
      const text = briefing.tldr ?? briefing.situation;
      return {
        intent,
        title: briefing.tldr
          ? `60-second brief · ${trust.asOf}`
          : `Summary · ${trust.asOf} — no 60-second read stored, using situation`,
        items: [{ text, section: "tldr" }],
      };
    }
    case "opening": {
      const lines = briefing.talkTrack?.length
        ? briefing.talkTrack.map((t) => ({ text: t, section: "talk" as const }))
        : briefing.discussionPoints.map((t) => ({ text: t, section: "discussion" as const }));
      const filtered = topics.length ? lines.filter((l) => mentions(l.text, topics)) : lines;
      if (topics.length && !filtered.length)
        return { intent, title: `No opening line mentions ${topics.map((t) => `"${t}"`).join(" or ")}`, items: [] };
      return {
        intent,
        title: briefing.talkTrack?.length
          ? "What to say first"
          : "What to say first — discussion points (no talk track stored)",
        items: filtered,
      };
    }
    case "questions": {
      const items: AnswerItem[] = [
        ...briefing.openQuestions.map((t) => ({ text: t, section: "questions" as const })),
        ...briefing.discussionPoints.map((t) => ({ text: t, section: "discussion" as const })),
      ];
      const filtered = topics.length ? items.filter((i) => mentions(i.text, topics)) : items;
      if (topics.length && !filtered.length)
        return { intent, title: `No question mentions ${topics.map((t) => `"${t}"`).join(" or ")}`, items: [] };
      return { intent, title: "Questions to ask", items: filtered };
    }
    case "risks": {
      const un = run.uncertain;
      const filtered = topics.length
        ? un.filter((d) => mentions(`${d.headline} ${d.summary} ${d.whyItMatters}`, topics))
        : un;
      if (topics.length && !filtered.length)
        return { intent, title: `No uncertain item mentions ${topics.map((t) => `"${t}"`).join(" or ")}`, items: [] };
      if (!filtered.length)
        return {
          intent,
          title: "Nothing flagged uncertain — not a guarantee",
          items: [],
        };
      return {
        intent,
        title: `${filtered.length} flagged uncertain — not established facts`,
        items: filtered.map((d) => ({ text: `Uncertain: ${d.headline} — ${d.summary}`, section: "uncertain" as const })),
      };
    }
    case "developments": {
      const sel = selectDevelopments(run, topics, ordinal);
      if (sel.problem) return { intent, title: sel.problem, items: [] };
      return {
        intent,
        title:
          sel.ordinal !== undefined
            ? `Development ${sel.ordinal}`
            : `Retained developments · ${trust.asOf}`,
        items: sel.devs.map((d) => devItem(d, "developments")),
      };
    }
    case "evidence": {
      if (/\b(audit|receipt|integrity|tamper)\b/.test(q))
        return { intent, title: "Audit & receipt status", items: [auditItem()] };
      const sel = selectDevelopments(run, topics, ordinal);
      if (sel.problem) return { intent, title: sel.problem, items: [] };
      // Evidence means sealed http(s) citations — an item with none is not
      // evidence, it is an unverifiable claim.
      const evidenced = sel.devs.filter((d) => citationsFor(d).length > 0);
      if (!evidenced.length)
        return {
          intent,
          title: "No sealed evidence links available for that",
          items: [],
        };
      return {
        intent,
        title:
          sel.ordinal !== undefined
            ? `Evidence for development ${sel.ordinal}`
            : `Evidence & sources · ${trust.asOf} — ${trust.citedSourceCount}/${trust.sourceCount} sealed links cited`,
        items: evidenced.map((d) => devItem(d, "sources")),
      };
    }
    default:
      return {
        intent: "unsupported",
        title:
          "Can't answer that from the stored brief — try summary, opening, questions, risks, developments, or evidence",
        items: [],
      };
  }
}
