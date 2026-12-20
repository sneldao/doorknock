# Photon messaging pilot

> Status: dev integration wired on 2026-12-19; SMS inbound is verified on dev, outbound SMS is blocked until 10DLC, and Telegram is still pending owner completion. No production channel is live.

## Product hypothesis

Doorknock should meet the operator where they already are: receive a meeting
request in a messaging thread, reply when the audited brief is ready, and answer
bounded follow-up questions against the sealed run in the same thread.

The pilot is deliberately thin:

1. inbound message arrives through Photon Beta;
2. Photon's Convex component verifies, stores, deduplicates, and batches the turn;
3. Doorknock's Convex action routes the command;
4. brief generation calls the existing public `POST /api/brief` SSE contract;
5. follow-up questions call the existing `POST /api/runs/<id>/ask` contract;
6. Photon sends the reply through the same Space.

This is not a replacement for the calendar/Zapier morning workflow. It is a
separate interactive messaging surface.

## Privacy boundary

Messaging-started briefs currently use the same public guest-brief path as the
web demo. They are **public demo briefs on the shared desk**. The bot's help
and start acknowledgement say so before generation.

Do not send confidential meeting notes, private calendar metadata, stealth
partnership names, or other sensitive context through this pilot. Private
signed-in briefs are deliberately not linkable yet; `use <run-id>` resolves
through the public desk only, and the archived `sample` run. The dev messaging
deployment may differ from the public app's run-storage deployment, so
selection first checks the messaging deployment's owner metadata and then falls
back to an unauthenticated `GET /api/runs/<id>` against `DOORKNOCK_APP_ORIGIN`.
That fallback cannot read private signed-in runs because the Convex action has
no owner session cookie; it also refuses receipt mismatches.

A later product slice can add account linking: signed-in web user creates a
short linking code, the messaging Space claims it, and subsequent briefs carry
that owner's WorkOS user id. Until then, treat this as a public demo/pilot
surface only.

## Abuse controls

- Generation is closed by default. A Space cannot create briefs until its exact
  Photon Space id is present in `PHOTON_ALLOWED_SPACES` on the Convex
  deployment. `*` exists as an escape hatch but should not be used for the
  first pilot.
- Each enrolled Space is limited to 3 generated briefs per 24-hour fixed
  window through the existing Convex rate-limiter component.
- Follow-up Q&A does not use a model or new research and stays bounded to
  sealed brief contents.
- Messages whose sender is itself a Photon `agent` are ignored to reduce
  bot-loop risk.
- Replies are truncated for messaging channels and use plain text.
- A finished run is never presented as trusted if it cannot be reopened or its
  receipt mismatches. A failed grounding audit is explicitly labelled as not
  trusted.

## Current dev resources

Non-secret identifiers only:

- Photon Beta project: `doorknock` / `pho_prj_01ma88467yfzwsc4e8hkdx89t1`
- Convex dev deployment: `https://bold-echidna-240.convex.cloud`
- Convex HTTP endpoint: `https://bold-echidna-240.convex.site/photon/webhook`
- Photon webhook destination: `pho_whd_01ma887nkjen8sq3d8fbb624s2`
  (`message.received`, API version `2026-07-01`)
- Photon plan: Free; one US local SMS number resource
  (`pho_res_01ma8brb8vfzv84qfhhqv3n5dv`) has been purchased at $2/month using
  organization credit. No paid plan, 10DLC registration, or dedicated line has
  been purchased. The phone number itself is intentionally not recorded here.

Secrets live only in Photon's control plane and the Convex deployment
environment. They must not be committed or pasted into docs/logs. The temporary
local transfer files used during setup were deleted after the deployment env
was set.

## Convex environment

Set these on the Convex deployment, not in browser code:

```bash
npx convex env set PHOTON_PROJECT_ID pho_prj_REPLACE
npx convex env set PHOTON_API_KEY pho_sk_REPLACE
npx convex env set PHOTON_WEBHOOK_SECRET whsec_REPLACE
npx convex env set DOORKNOCK_APP_ORIGIN https://doorknock-b3xki.sprites.app
# comma-separated exact Space ids; omit or empty means generation is closed
npx convex env set PHOTON_ALLOWED_SPACES pho_spc_REPLACE
```

`PHOTON_API_KEY` needs `project:write` for the component to send. The key used
for the current dev setup was created with only that permission and Photon’s
default 90-day lifetime; rotate or replace it before expiry if the pilot is
still active.

`DOORKNOCK_APP_ORIGIN` must be a publicly reachable Doorknock deployment.
Convex cloud cannot reach a developer's localhost. The dev pilot currently
uses the live Sprite for generation and follow-up extraction.

## Channel status

### Telegram

Telegram is the intended first interactive channel because bot connection is
free and Photon does not charge per Telegram message. A connection setup was
started on 2026-12-19 and is pending the owner's Telegram-side completion in
Photon's bot manager. Setup id: `pho_opr_01ma888j6wesjtfxqnby3qdtnk`.

After the bot is connected:

1. open the bot in Telegram and send `help`;
2. confirm the help reply arrives;
3. send `space` and copy the exact `pho_spc_...` id;
4. set that id in `PHOTON_ALLOWED_SPACES` on the Convex dev deployment;
5. test `use sample`, then `summary` or `what should I ask them?`;
6. only then test one synthetic public brief, for example:
   `brief me on ExampleCo tomorrow at 10am for a partnership discussion`.

### SMS

A US local number was purchased on 2026-12-19 with organization credit after
the owner explicitly approved the number-only path. The carrier-activation
notice later cleared. The first real SMS test on 2026-12-20 sent `help` from
the owner's phone. Photon delivered it to the signed Convex webhook as an SMS
message, the component marked it handled, and Doorknock touched real Space
`pho_spc_3thcjgc5pyhzrvs3y1jzewxt42`.

The correct help reply was composed in the component outbox, but Photon refused
the outbound send with `409 SMS_CAMPAIGN_NOT_ELIGIBLE` because no approved
10DLC campaign is assigned. SMS also does not support the component's
mark-space-read operation (`422 OPERATION_UNAVAILABLE`). Neither failure is a
product bug: they are expected consequences of the approved number-only scope.

Therefore inbound SMS ingestion is proven; two-way SMS is not. Do not start
10DLC brand/campaign registration casually: it requires public brand/website,
opt-in, privacy-policy, sample-message, and keyword evidence, plus fees that
are partly excluded from credit.

### Hosted email

Hosted email is not configured in this slice. It remains the preferred second
long-form channel after Telegram, but no inbox or domain has been created or
tested.

Do not use a real domain's existing MX records for email. If custom-domain
email is ever preferred, use an unused subdomain and follow Photon's DNS guide.

## Verification evidence so far

Dev-only verification completed on 2026-12-19/20:

- `npx convex dev --once` installed the `photon` component and pushed the app
  functions cleanly to `bold-echidna-240`.
- An unsigned empty POST to `/photon/webhook` returned `401 Missing required
  headers`, confirming the signed webhook boundary is active.
- Photon's dashboard-sent signed `webhook.ping` test event reached the deployed
  Convex HTTP endpoint and was answered HTTP 200, proving the real webhook
  destination, network path, and signing-secret configuration.
- A correctly signed synthetic `message.received` smoke event returned `200 ok`.
- The component stored the inbound message, invoked `photonAgent.respond`, and
  wrote `pho_spc_doorknock_local_smoke` to `messagingSpaces`.
- The help reply was composed and entered Photon's outbox. Its send then failed
  with the expected validation error because the first synthetic smoke ids were
  not valid Photon TypeIDs; this proved the app-side turn logic without claiming
  real channel delivery.
- A second smoke pass used syntactically valid but nonexistent TypeIDs. `use
  sample` selected the archived run, `summary` fetched the live public
  `/api/runs/sample/ask` answer and composed the extracted 60-second brief in
  the outbox, and a brief request in an unenrolled Space was refused before any
  research spend. Those sends authenticated successfully and then ended in the
  expected Photon `404 SPACE_NOT_FOUND` because no real Space exists for the
  synthetic ids.
- `tests/convex/runs.vitest.ts` covers the messaging Space state round trip and
  proves `publicRunMeta` hides owner-private briefs.
- A real SMS `help` message reached the component as platform `sms`, was marked
  handled, and caused the correct help response to be composed. The outbound
  send then failed with the expected `409 SMS_CAMPAIGN_NOT_ELIGIBLE` because
  no 10DLC campaign exists.

Not yet proven: a real Telegram/email inbound message, any real outbound
Photon delivery, generation against an enrolled Space, or production
deployment. SMS inbound is proven; SMS outbound remains unavailable until
10DLC.

## First real end-to-end test protocol

Use synthetic/non-confidential input only.

1. Complete Telegram bot connection.
2. Send `help`; expect the command list and public-demo privacy warning.
3. Send `use sample`; expect the archived sample to become active.
4. Ask `what should I ask them?`; expect extracted questions from the sealed
   sample, not newly invented advice.
5. Send `space`; enroll the exact Space id in `PHOTON_ALLOWED_SPACES`.
6. Send the ExampleCo brief request above; expect an immediate public-demo
   acknowledgement, then a completion message with audit/receipt status and a
   run link.
7. Ask `risks` and `evidence` in the same thread.
8. Inspect the Photon dashboard event delivery and the component outbox before
   claiming the pilot in `hackathon.md` or a Build Break submission.

## Explicit non-goals for this slice

- no 10DLC registration or expectation of outbound SMS delivery;
- no dedicated iMessage/WhatsApp line;
- no paid Photon upgrade;
- no private meeting content;
- no production rollout;
- no calendar ingestion;
- no general-purpose chatbot answers outside the sealed brief contract.
