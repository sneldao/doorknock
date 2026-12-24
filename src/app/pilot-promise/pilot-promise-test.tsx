"use client";

import { useMemo, useState } from "react";
import {
  PROMISE_LABELS,
  QUESTION_LIBRARY,
  TEAM_LIBRARY,
  approvalResolution,
  buildReceipt,
  capacityLine,
  capacityStatus,
  outcomeTitle,
  promiseLabel,
  questionList,
  type PromiseChoice,
  type QuestionId,
  type TeamId,
} from "@/lib/pilot-promise";
import "./pilot-promise.css";

type Stage = "intro" | "first" | "evidence" | "capacity" | "receipt";

const stages: { id: Exclude<Stage, "intro">; label: string }[] = [
  { id: "first", label: "The ask" },
  { id: "evidence", label: "The evidence" },
  { id: "capacity", label: "The constraint" },
  { id: "receipt", label: "The receipt" },
];

const firstChoices: PromiseChoice[] = ["all", "two", "conditional", "defer", "question"];
const finalChoices: PromiseChoice[] = ["all", "two", "conditional", "defer", "question"];
const questionIds = Object.keys(QUESTION_LIBRARY) as QuestionId[];
const teamIds = Object.keys(TEAM_LIBRARY) as TeamId[];

export default function PilotPromiseTest() {
  const [stage, setStage] = useState<Stage>("intro");
  const [firstChoice, setFirstChoice] = useState<PromiseChoice | null>(null);
  const [finalChoice, setFinalChoice] = useState<PromiseChoice | null>(null);
  const [selectedTeams, setSelectedTeams] = useState<TeamId[]>(teamIds);
  const [availableHours, setAvailableHours] = useState(100);
  const [questions, setQuestions] = useState<QuestionId[]>([]);
  const [role, setRole] = useState("");
  const [frequency, setFrequency] = useState("");
  const [reflection, setReflection] = useState("");
  const [copied, setCopied] = useState("");
  const [channel] = useState(() => {
    if (typeof window === "undefined") return "";
    const value = new URLSearchParams(window.location.search).get("c")?.trim().toLowerCase() ?? "";
    return /^[a-z0-9-]{1,32}$/.test(value) ? value : "";
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const state = useMemo(
    () => ({
      firstChoice,
      finalChoice,
      selectedTeams,
      availableHours,
      questions,
      role,
      frequency,
      reflection,
    }),
    [availableHours, finalChoice, firstChoice, frequency, questions, reflection, role, selectedTeams],
  );
  const capacity = useMemo(() => capacityStatus(availableHours, selectedTeams), [availableHours, selectedTeams]);
  const receipt = useMemo(() => buildReceipt(state), [state]);
  const receiptOnly = useMemo(
    () => buildReceipt({ ...state, role: "", frequency: "", reflection: "" }),
    [state],
  );
  const title = outcomeTitle(state);
  const approval = approvalResolution(state);
  const askedQuestions = questionList(questions);

  function chooseFirst(choice: PromiseChoice) {
    setFirstChoice(choice);
    setStage("evidence");
  }

  function chooseFinal(choice: PromiseChoice) {
    if ((choice === "all" || choice === "conditional") && selectedTeams.length !== teamIds.length) {
      setSelectedTeams(teamIds);
    }
    if (choice === "two" && selectedTeams.length === teamIds.length) {
      setSelectedTeams(["alpha", "compass"]);
    }
    setFinalChoice(choice);
    setStage("receipt");
  }

  function toggleQuestion(id: QuestionId) {
    setQuestions((current) => (current.includes(id) ? current.filter((q) => q !== id) : [...current, id]));
  }

  function toggleTeam(id: TeamId) {
    setSelectedTeams((current) => (current.includes(id) ? current.filter((team) => team !== id) : [...current, id]));
  }

  async function submitFeedback() {
    if (!firstChoice || !finalChoice || submitting || submitted) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const response = await fetch("/api/pilot-promise-feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          firstChoice,
          finalChoice,
          selectedTeams,
          availableHours,
          questions,
          ...(role ? { role } : {}),
          ...(frequency ? { frequency } : {}),
          ...(reflection.trim() ? { reflection: reflection.trim() } : {}),
          ...(channel ? { channel } : {}),
        }),
      });
      if (!response.ok) throw new Error("submit failed");
      setSubmitted(true);
    } catch {
      setSubmitError("Could not submit from here. Copying the receipt back into the thread still works.");
    } finally {
      setSubmitting(false);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
      setCopied(label);
    }
    window.setTimeout(() => setCopied(""), 2200);
  }

  function restart() {
    setStage("intro");
    setFirstChoice(null);
    setFinalChoice(null);
    setSelectedTeams(teamIds);
    setAvailableHours(100);
    setQuestions([]);
    setRole("");
    setFrequency("");
    setReflection("");
    setSubmitted(false);
    setSubmitError("");
  }

  return (
    <main className="pp">
      {stage !== "intro" ? (
        <nav className="pp-progress" aria-label="Pilot Promise Test progress">
          {stages.map((item) => (
            <span key={item.id} className={item.id === stage ? "pp-step pp-step-on" : "pp-step"}>
              {item.label}
            </span>
          ))}
        </nav>
      ) : null}

      {stage === "intro" ? (
        <section className="pp-hero" aria-labelledby="pp-title">
          <div className="pp-hero-copy">
            <p className="pp-kicker">Fictional scoping puzzle · about ninety seconds</p>
            <h1 id="pp-title">Three teams want in. <em>What can you promise?</em></h1>
            <p className="pp-lede">
              Northwind wants a thirty-day customer pilot. You have one hundred staff hours,
              two imperfect accounts of what happened last time, and one decision that is still reversible.
            </p>
            <div className="pp-assurances" aria-label="Research boundaries">
              <span>No sales pitch</span>
              <span>No confidential information</span>
              <span>Feedback only if you choose</span>
            </div>
            <button className="pp-primary" type="button" onClick={() => setStage("first")}>
              Start the test
            </button>
          </div>
          <div className="pp-ticket" aria-label="Scenario summary">
            <span className="pp-ticket-label">Customer ask</span>
            <strong>“Can all three teams join the pilot?”</strong>
            <dl>
              <div><dt>Capacity</dt><dd>100 staff hours</dd></div>
              <div><dt>Alpha</dt><dd>32h</dd></div>
              <div><dt>Beacon</dt><dd>28h</dd></div>
              <div><dt>Compass</dt><dd>36h</dd></div>
            </dl>
          </div>
        </section>
      ) : null}

      {stage === "first" ? (
        <section className="pp-panel pp-narrow" aria-labelledby="pp-first-title">
          <p className="pp-kicker">First instinct</p>
          <h2 id="pp-first-title">The customer is waiting. What do you say?</h2>
          <blockquote className="pp-quote">
            “We have Alpha, Beacon and Compass ready for a thirty-day onboarding pilot.
            Can all three teams join?”
          </blockquote>
          <div className="pp-facts">
            <span>100 staff hours available</span>
            <span>96 hours estimated across all three teams</span>
            <span>The customer wants an answer on this call</span>
          </div>
          <div className="pp-choice-list">
            {firstChoices.map((choice) => (
              <button key={choice} type="button" className="pp-choice" onClick={() => chooseFirst(choice)}>
                {PROMISE_LABELS[choice]}
              </button>
            ))}
          </div>
          <p className="pp-footnote">There is no single correct answer. Your first instinct is part of the receipt.</p>
        </section>
      ) : null}

      {stage === "evidence" ? (
        <section className="pp-panel" aria-labelledby="pp-evidence-title">
          <p className="pp-kicker">The desk has two field notes</p>
          <h2 id="pp-evidence-title">Before you revise the promise, what do you want to know?</h2>
          <div className="pp-evidence-grid">
            <article className="pp-note">
              <span>Delivery note · Beacon</span>
              <p>Beacon waited fourteen days for approval in a prior rollout. The sponsor thought procurement had already approved it.</p>
            </article>
            <article className="pp-note">
              <span>Delivery note · Compass</span>
              <p>Compass can start Monday, but only twenty-four of its thirty-six hours can happen before day twenty.</p>
            </article>
          </div>
          <fieldset className="pp-question-set">
            <legend>Choose the questions you would bring into the call</legend>
            {questionIds.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={questions.includes(id)}
                className={questions.includes(id) ? "pp-question pp-question-on" : "pp-question"}
                onClick={() => toggleQuestion(id)}
              >
                {QUESTION_LIBRARY[id]}
              </button>
            ))}
          </fieldset>
          <div className="pp-actions">
            <button className="pp-secondary" type="button" onClick={() => setStage("first")}>Back</button>
            <button className="pp-primary" type="button" onClick={() => setStage("capacity")}>Test the constraint</button>
          </div>
        </section>
      ) : null}

      {stage === "capacity" ? (
        <section className="pp-panel" aria-labelledby="pp-capacity-title">
          <p className="pp-kicker">Move the constraint</p>
          <h2 id="pp-capacity-title">Shape the scope, then write the answer.</h2>
          <div className="pp-capacity-grid">
            <div className="pp-lab">
              <div className="pp-hours-row">
                <label htmlFor="pp-hours">Available staff hours</label>
                <strong>{availableHours}h</strong>
              </div>
              <input
                id="pp-hours"
                type="range"
                min="70"
                max="120"
                step="5"
                value={availableHours}
                onChange={(event) => setAvailableHours(Number(event.target.value))}
              />
              <div className="pp-teams" aria-label="Teams in scope">
                {teamIds.map((id) => {
                  const team = TEAM_LIBRARY[id];
                  const active = selectedTeams.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      className={active ? "pp-team pp-team-on" : "pp-team"}
                      onClick={() => toggleTeam(id)}
                    >
                      <strong>{team.name}</strong>
                      <span>{team.hours}h</span>
                      <small>{team.note}</small>
                    </button>
                  );
                })}
              </div>
              <div className={capacity.fits ? "pp-meter pp-meter-fit" : "pp-meter pp-meter-over"}>
                <div className="pp-meter-track" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, (capacity.planned / Math.max(1, capacity.available)) * 100)}%` }} />
                </div>
                <strong>{capacityLine(capacity)}</strong>
              </div>
            </div>
            <div className="pp-final">
              <h3>What would you say now?</h3>
              <div className="pp-choice-list">
                {finalChoices.map((choice) => (
                  <button key={choice} type="button" className="pp-choice" onClick={() => chooseFinal(choice)}>
                    {PROMISE_LABELS[choice]}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="pp-actions">
            <button className="pp-secondary" type="button" onClick={() => setStage("evidence")}>Back</button>
          </div>
        </section>
      ) : null}

      {stage === "receipt" ? (
        <section className="pp-receipt-layout" aria-labelledby="pp-receipt-title">
          <div className="pp-receipt-card">
            <p className="pp-kicker">Pilot promise receipt</p>
            <h2 id="pp-receipt-title">{title}</h2>
            <span className={capacity.fits ? "pp-stamp pp-stamp-fit" : "pp-stamp"}>
              {capacity.fits ? "Fits the hours entered" : "Over capacity"}
            </span>
            <dl className="pp-receipt-lines">
              <div><dt>First instinct</dt><dd>{promiseLabel(firstChoice)}</dd></div>
              <div><dt>After the evidence</dt><dd>{promiseLabel(finalChoice)}</dd></div>
              <div><dt>Capacity</dt><dd>{capacityLine(capacity)}</dd></div>
              <div><dt>Approval</dt><dd>{approval}</dd></div>
            </dl>
            <div className="pp-takeaway">
              <h3>Checklist to steal</h3>
              <ul>
                <li>Write capacity separately from approval.</li>
                <li>Name the owner of every unresolved dependency.</li>
                <li>Say what evidence would change the scope.</li>
                <li>Record what remains unknown.</li>
              </ul>
            </div>
            {askedQuestions.length ? (
              <div className="pp-takeaway">
                <h3>Your call questions</h3>
                <ul>{askedQuestions.map((question) => <li key={question}>{question}</li>)}</ul>
              </div>
            ) : null}
          </div>
          <div className="pp-feedback">
            <h2>One line is enough.</h2>
            <p>
              This is a research prototype. Nothing is tracked while you play. If you press submit,
              only the choices on the receipt plus the optional context below are stored — no name,
              email or customer details. You can copy the receipt back into the message thread instead.
              <strong> What felt most or least like your real work?</strong>
            </p>
            <div className="pp-feedback-grid">
              <label>
                Role <span>(optional)</span>
                <select value={role} onChange={(event) => setRole(event.target.value)}>
                  <option value="">Prefer not to say</option>
                  <option value="Sales engineering / technical presales">Sales engineering / technical presales</option>
                  <option value="Implementation / delivery">Implementation / delivery</option>
                  <option value="Both or adjacent">Both or adjacent</option>
                </select>
              </label>
              <label>
                Pilot/scoping frequency <span>(optional)</span>
                <select value={frequency} onChange={(event) => setFrequency(event.target.value)}>
                  <option value="">Prefer not to say</option>
                  <option value="0–1 per month">0–1 per month</option>
                  <option value="2–4 per month">2–4 per month</option>
                  <option value="5+ per month">5+ per month</option>
                </select>
              </label>
            </div>
            <label>
              What felt most or least real?
              <textarea
                value={reflection}
                maxLength={500}
                rows={3}
                placeholder="Please do not include customer-confidential details."
                onChange={(event) => setReflection(event.target.value)}
              />
            </label>
            <div className="pp-copy-row">
              <button className="pp-primary" type="button" disabled={submitting || submitted} onClick={() => void submitFeedback()}>
                {submitted ? "Feedback submitted" : submitting ? "Submitting…" : "Submit anonymous feedback"}
              </button>
              <button className="pp-secondary" type="button" onClick={() => void copyText(receiptOnly, "receipt")}>Copy receipt</button>
              <button className="pp-secondary" type="button" onClick={() => void copyText(receipt, "feedback")}>Copy receipt + feedback</button>
            </div>
            <p className="pp-copy-status" role="status">
              {submitted ? "Thank you — submitted. You can still copy the receipt for your own notes." : copied ? "Copied. Paste it back into the message thread if you are willing." : submitError}
            </p>
            <button className="pp-quiet" type="button" onClick={restart}>Run it again</button>
          </div>
        </section>
      ) : null}
    </main>
  );
}
