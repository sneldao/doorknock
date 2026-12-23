# Doorknock — Privacy & Data Handling

Doorknock runs inside the Anna App runtime. It has no server of its own, no
third-party database, no analytics, and no API keys. Storage is Anna
**host-managed** — records live in the app's bucket through the Anna host, so
they are held by the platform, not only on your device.

## What it stores

In the app's own Anna storage bucket on the account that installed it:

- `meetings/<id>` — meeting workspace records you create: objective, people,
  agenda, time budget, question playbook, the excerpts and citations you
  paste in, decisions, actions and due dates.
- `briefs/<timestamp>`, `briefs/last`, `doorknock/active-task` — research
  run records. `briefs/` holds generated briefs (including resumed runs) and
  is still written by the optional research path; `active-task` seals an
  interrupted run so it can resume. They are never migrated into `meetings/`.

There is no cross-account access and no sharing between apps.

## Retention

`meetings/` records have no automatic expiry — they stay until you delete
them, and deletion is always behind an explicit confirmation.

## What it sends

The manual workspace path (agenda, evidence, timer, decisions, carry-over)
makes **no model or search calls** — its only network traffic is the Anna
host storage above.

Transcript extraction, when you paste a transcript and confirm, sends that
transcript excerpt to `llm.complete` (the model on your Anna account / your
BYOK key) for structuring — chunked when long, never searched, never stored
beyond the items you accept and their evidence quotes. Attendee names you
enter for research are disclosed verbatim in the confirmation dialog before
anything runs.

If you explicitly start the optional research step, and only after reviewing
the dedicated research fields:

| Call | Payload | Goes to |
|---|---|---|
| `web.search` | the reviewed research fields and generated query strings | Anna's host-managed search provider (routed by the Anna host, your quota) |
| `llm.complete` | the prompt — which includes the submitted fields plus the search snippets | the model configured on your Anna account / your BYOK key |

Private meeting notes are **never** transferred into a research request
automatically. Every research attempt — including retries and resumes —
requires confirmation first, with an upfront CU estimate. Anna reports CU;
how that maps to the publishing-standard Energy bands is **unconfirmed** —
no Energy figure is claimed.

No email address, calendar, contacts, or account data is read — Doorknock
never requests those scopes. Calendar interop is user-carried: when you
paste calendar content, an invite email, or choose an .ics file, that text
is parsed locally in the app and becomes ordinary `meetings/` records —
the file never leaves the app, no calendar service is ever connected, and
exporting .ics produces a local download only.

## Contact

Questions or a data request: open an issue at
<https://github.com/sneldao/doorknock>.
