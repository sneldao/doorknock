"use client";

import { useEffect, useRef, useState } from "react";
import type { Answer } from "@/lib/brief-answers";

const QUICK: { label: string; question: string }[] = [
  { label: "Opening lines", question: "What should I say first?" },
  { label: "Questions to ask", question: "What should I ask?" },
  { label: "What’s uncertain?", question: "What is uncertain?" },
  { label: "Evidence for #1", question: "Which sources support development 1?" },
];

interface QA {
  question: string;
  answer: Answer;
}

export function AskBrief({ runId }: { runId: string }) {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<QA[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  async function ask(q: string) {
    const text = q.trim();
    if (!text || pending) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text }),
        signal: ctrl.signal,
      });
      const data = (await res.json().catch(() => null)) as
        | { id?: string; answer?: Answer; error?: string }
        | null;
      if (!res.ok || !data?.answer || data.id !== runId) {
        if (res.status === 404)
          setError("That brief is unavailable — it may have expired or require sign-in.");
        else if (res.status === 429) setError("Too many questions — wait a moment and try again.");
        else setError(data?.error ?? `Ask failed (${res.status}).`);
        return;
      }
      setHistory((h) => [{ question: text, answer: data.answer! }, ...h].slice(0, 5));
      setQuestion("");
    } catch (err) {
      if ((err as Error).name !== "AbortError") setError("Ask failed — could not reach the desk.");
    } finally {
      if (abortRef.current === ctrl) setPending(false);
    }
  }

  function clear() {
    setHistory([]);
    setQuestion("");
    setError(null);
  }

  const [latest, ...previous] = history;

  return (
    <section
      id="ask"
      className="no-print mt-6 scroll-mt-24 border border-[var(--color-rule)] border-t-2 border-t-[var(--color-verified)] bg-[var(--color-paper-deep)] px-4 py-4 sm:px-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="font-masthead text-lg font-semibold">Ask this brief</h3>
        <span className="mono-label">Answers use only this brief · no new research</span>
      </div>
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <label className="min-w-56 flex-1">
          <span className="sr-only">Ask this brief a question</span>
          <input
            className="field !py-2.5"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={400}
            placeholder={runId === "sample" ? "What changed at AWS?" : "Ask about a development, a risk, a source…"}
          />
        </label>
        <button
          type="submit"
          className="knock !min-h-9 !py-2.5 !px-4 !text-[11px]"
          disabled={pending || !question.trim()}
        >
          Ask
        </button>
      </form>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {QUICK.map((q) => (
          <button
            key={q.label}
            type="button"
            className="!min-h-9 !py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-ink-soft)] underline decoration-dotted underline-offset-4 hover:text-[var(--color-ink)] disabled:opacity-50"
            disabled={pending}
            onClick={() => void ask(q.question)}
          >
            {q.label}
          </button>
        ))}
        {history.length > 0 && (
          <button
            type="button"
            className="!min-h-9 !py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-stamp)] underline decoration-dotted underline-offset-4 disabled:opacity-50"
            disabled={pending}
            onClick={clear}
          >
            Clear questions
          </button>
        )}
      </div>

      <div aria-live="polite" className="mt-3">
        {pending && (
          <p className="font-mono text-xs text-[var(--color-ink-soft)]">
            Reading the brief <span className="caret-blink">▌</span>
          </p>
        )}
        {error && !pending && (
          <p className="font-mono text-xs text-[var(--color-stamp)]">{error}</p>
        )}
        {latest && !pending && !error && (
          <div className="mt-2">
            <p className="mono-label">{latest.question}</p>
            <AnswerBody answer={latest.answer} />
          </div>
        )}
        {previous.length > 0 && (
          <details className="mt-3">
            <summary className="mono-label cursor-pointer">
              Earlier questions ({previous.length})
            </summary>
            <div className="mt-2 grid gap-4">
              {previous.map((qa, i) => (
                <div key={i} className="border-l-2 border-[var(--color-rule)] pl-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-ink-soft)]">
                    {qa.question}
                  </p>
                  <AnswerBody answer={qa.answer} />
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </section>
  );
}

function AnswerBody({ answer }: { answer: Answer }) {
  return (
    <>
      <p className="mt-1 text-[15px] font-medium">{answer.title}</p>
      {answer.items.length > 0 && (
        <ul className="mt-1.5 grid list-none gap-1.5 pl-0">
          {answer.items.map((item, i) => (
            <li
              key={i}
              className="border-l-[3px] border-[var(--color-rule)] pl-3 text-[13.5px] leading-relaxed break-words"
            >
              <a
                href={`#${item.section}`}
                className="mr-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--color-ink-soft)] underline decoration-dotted"
              >
                {item.section}
              </a>
              {item.text}
              {item.quote && (
                <span className="mt-0.5 block text-[13px] italic text-[var(--color-ink-soft)]">
                  “{item.quote}”
                </span>
              )}
              {item.citations && item.citations.length > 0 && (
                <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                  {item.citations.map((c) => (
                    <a
                      key={c.url}
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-[11px] underline decoration-dotted break-all"
                    >
                      {c.title || c.url}
                      {c.published ? ` · ${c.published.slice(0, 10)}` : ""}
                    </a>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
