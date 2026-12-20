# Three teams want in

Proof-of-concept for the silent 30-second opening motion piece described in
[Two storyboards](../desk-storyboards.md). A single portable HTML file —
`.next/three-teams.html` — plays four paper-dossier shots in the browser via
`<ef-timegroup>` (Editframe `@editframe/elements@0.61.17`). No MP4 is rendered
and no new audio is produced; playback is click-to-play with play/pause,
scrub, and replay controls below the stage.

## Time map

- **0–8s** — three volunteer tickets, "100 staff hours" pad, pencil circles
  the missing owner on "Who will confirm the plan?"
- **8–19s** — Atlassian survey clipping: "54% frequently left meetings unclear
  about next steps or who owned which task" with pencil underline and margin
  note
- **19–24s** — empty chair, sealed field-note letter ("Our approval step alone
  took two weeks."), Northwind attribution
- **24–30s** — knocker strikes twice, the door swings open and the frame
  dissolves to reveal the real Northwind meeting table
- **~27s** — door fully open; the screenshot is the reveal

The table screenshot is a static capture of the fictional Northwind example
recorded during local review — it is not a live product view. The survey
figure cites
[Atlassian, 2024 · 5,000 knowledge workers surveyed](https://www.atlassian.com/blog/teamwork/page-led-meetings).

## Build

From the repo root:

```sh
mkdir -p .next/dk-opener-tool
npm install --prefix .next/dk-opener-tool --ignore-scripts --no-audit --no-fund --no-save --package-lock=false @editframe/elements@0.61.17
node docs/video/opening/pack.mjs
```

Output: `.next/three-teams.html` (fonts, SDK, and image inlined; open in any
modern browser, no server needed). Source files live in this directory:
`opening.html`, `opening.css`, `player.js`, `pack.mjs`, `table.png`.

## The 100-second film (v5)

`node docs/video/opening/pack.mjs --film` extends the opening into the full
review cut — `.next/three-teams-v5.html` + `.srt`:

- **30–35s** — bridge: "How long does setup take?" (George's v4 narration,
  reused) over the two answer cards
- **35–95s** — the demonstration: v4 footage from 14.4s (the adoption-statistic
  detour and duplicated door sequence are cut) in a window beside live meeting
  notes; audio is the v4 baked mix, so narration, music and foley stay in sync
- **95–100s** — the answer card resolves the opening's blank owner line:
  "Two teams fit. 80 of 100 staff hours. Who will confirm the plan? Sam."

Captions are baked from ElevenLabs word alignment (`george-words.json`) with
cue-level fallbacks; cues 3–6 of v4 (the adoption comparison) are dropped.

## v6 — the 63-second Application cut

`three-teams-v6.mp4` restructures the film for pace: compressed opening
(`data-rate` timing compression in player.js — the SDK pins CSS animations to
shot-local time, so scaling animation durations compresses each shot), then ten
zero-gap jump-cut demo segments defined in `segments.json` (the single source of
truth for captions, footage windows and closing-audio offset). Margin artefacts
(shortfall ticket, fits ticket, on-the-record stamp) and sidebar beats are pure
functions of demo-local time in player.js. Fixed-mode timegroups never hide
children, so player.js drives per-segment visibility manually.

### Opening narration (v6.1)

`docs/video/audio/opening-vo-1/2/3.mp3` — ElevenLabs George
(voice `JBFqnCBsd6RMkjVDRZzb`, `eleven_flash_v2_5`, with-timestamps), three lines
that frame the film for a cold viewer: the scene ("Before every customer pilot,
someone promises what the team can deliver.", 0.35s), the problem ("Over half
of us often leave meetings unclear what happens next.", 4.7s), and the product
promise ("Doorknock. Check your pilot plan before you commit.", 10.55s — over
the door opening, where the same words appear on screen). Word-level captions derive from the character alignment JSONs in
`buildCaptions()`; the music bed ducks to 0.38 under both lines (player.js).
Generation script pattern: POST `/v1/text-to-speech/{voice}/with-timestamps`
with the alignment JSON + base64 mp3 saved side by side.

## Rendering the MP4

`three-teams-v5.mp4` (in `docs/video/` and Downloads) is rendered in-browser,
no sandbox or ffmpeg assembly needed:

```sh
node docs/video/opening/pack.mjs --film
node docs/video/opening/pack-render.mjs
node docs/video/opening/render-server.mjs .next/v6-render.mp4 &
# open http://localhost:8931/ in Chrome, then in the console:
#   window.__renderFilm({})
```

`renderTimegroupToVideo` (`@editframe/elements`) walks every frame through
`seekForRender` at 24fps, rasterizes the composition (including the ef-video
footage) and mixes all audio leaves, hardware-encoding to MP4 in about one
realtime pass on Apple Silicon (~100s wall for 100s of film). The player-chrome
controls never enter the frame because only `#reel` is captured.
