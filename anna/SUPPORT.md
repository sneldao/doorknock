# Doorknock (Anna App) — Support

**App:** Doorknock · app id 938 · slug `doorknock`
**What it does:** a standalone meeting workspace — objective, agenda, people,
time budget and question playbook; your own cited evidence excerpts; an
in-meeting timer, decisions and owned actions; unresolved work carries into
the next meeting. Optional research (Anna's managed `web.search` +
`llm.complete`) is a separate, confirm-first step — the core workspace makes
no AI calls at all.

## Quick fixes

| Symptom | What to do |
|---|---|
| A quote or figure is flagged "needs review" | Working as designed: it doesn't match any excerpt you cited. Check the excerpt/URL, or leave it flagged — it's preserved, never silently accepted or deleted. |
| Reopened meeting looks empty | Meetings live in the app's own Anna storage under `meetings/` on the installing account. Reinstalling under a different account starts empty. Older `briefs/` records are separate and not migrated. |
| Research step won't start | It's optional and confirm-first. Check your Anna plan/quota — the workspace itself doesn't need it. |
| Something carried over you didn't expect | Only unresolved items (open actions, undecided questions) move to the next meeting. Resolved work stays behind. |

## Data & privacy in one paragraph

Meeting records stay in your own Anna app storage (`meetings/` keys, no
automatic expiry, deleted only when you confirm deletion). Optional research
sends only the fields you review to Anna's host-managed search and your
configured model — never your private notes automatically. No third-party
database, no analytics, no credentials held. See `PRIVACY.md`.

## Contact

- Issues / questions: open an issue at <https://github.com/sneldao/doorknock>
- Anna program questions: the Builder Discord or `forum.anna.partners`
- Grant/billing questions: Anna support via the Developer Console / `dev@anna.partners`
