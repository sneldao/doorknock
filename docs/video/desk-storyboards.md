# Three teams want in

Two paper edits for Doorknock | 19 Dec 2026 | [Positioning](../plan/desk-positioning.md) · [Evidence and claim limits](../plan/desk-evidence.md) · [Track brief](../plan/burn-the-chat.md)

**Decision for both cuts:** What can we promise Northwind with 100 hours available? The first frame must work without sound. Show three paper invitations and the question **“Three teams want in. How many can we actually support?”** before showing a single control.

Drafts only. No new footage, speech, music or uploads. Times in the first column are elapsed seconds in the proposed cut. `V2` means approximate source seconds in the local, silent `living-desk-v2.mp4` (1280×900), the same picture as v4. `New` means proposed editorial art, never simulated product behavior. Verify exact frames in the edit. Where a shot runs longer than its source, hold the readable end frame or cut to a detail, never slow the live clock. Use the [v4 captions](living-desk-v4.srt) for orientation, not as captions for these scripts.

## A. Product film — 100 seconds

For a viewer with no prior context. They should be able to explain who is making a promise, why it could go wrong and what changed. Let the blank owner line run through the film.

| Seconds | Picture and sound | Proposed voiceover |
| --- | --- | --- |
| 00–08 | New: three volunteer slips land on a 30-day calendar. “Available: 100 staff hours.” The line “Confirm plan: ____” stays empty. Paper and one quiet tick. | You're scoping a customer pilot. Three teams want in. What can you promise, and who will confirm it? |
| 08–19 | New: review pencil circles the empty line. One research clipping slides in; use the exact card below for the entire beat. No floating numbers. | In an Atlassian survey of five thousand knowledge workers, over half said they frequently left meetings unclear about next steps or who owned what. |
| 19–27 | New: an empty chair holds a field note. Cut to V2 00–06 for the door. Drop music for the double knock. | What if the missing detail was in the hands of someone who wasn't in the room? |
| 27–36 | V2 06–08: door opens. Hold on Northwind and the objective. Start the persistent “Fictional example” label. | Meet Doorknock. It helps you check a plan before you commit. Today, you're scoping a thirty-day pilot with Northwind. |
| 36–46 | V2 14–21: inspect source 04. Hold “standard setup” and show the custom integration caveat in context. Soft paper turn. | The interview sounds reassuring. Most teams finish setup in an afternoon. But that estimate is for the standard connector. |
| 46–54 | V2 22–26: select field notes 05. Hold the quote, then match back to the same seat. | One team needed a custom connector. Approval alone took two weeks. Both accounts could be right. |
| 54–64 | V2 26–36: brass thread, question, pin and agenda. Keep both excerpts legible. Pin lands in the pause. | Put them side by side. Will Northwind need custom approval? Pin that question to the agenda, with both sources attached. |
| 64–71 | V2 38–42 then 44–47: clock, then Interested. A tick gives way to the draft slip. | Ask the partner about approvals. Now check what your own team can deliver. |
| 71–80 | V2 47–54: hold on 120 against 100, then show three becoming two and the ruler moving to 80. | Setup and support take forty hours per team. Promise all three and you're twenty hours short. Two fit, with room to spare. |
| 80–89 | V2 54–63: Sam appears on DRAFT, deliberate Record click, stamp, then envelope. Leave the stamp audible. | Once both sides agree on the scope, record it. Sam will confirm the two-team plan. The follow-up is ready for review. |
| 89–95 | V2 64–67 then 70–73: hold on Sam, match cut to reopening dossier. New: complete the opening line “Confirm plan: Sam.” | Next time, start with the decision you made and the question still open. |
| 95–100 | New: quiet door plate, wordmark, “Try the fictional pilot.” Two-note resolution. | Doorknock. Come prepared for the other side of the table. |

## B. Application demo — 60 seconds

For [Burn the Chat](https://www.burnthechat.com/submissions/). Keep most of the minute on working software. No code tour: show the same meeting changing from evidence to question to instrument to commitment. The [Application criteria](https://www.burnthechat.com/) are usefulness, interface fit and UX polish.

| Seconds | Picture and sound | Proposed voiceover |
| --- | --- | --- |
| 00–06 | New: three slips, 100 hours, blank owner. First-frame question. | Three teams want a pilot. You have a hundred hours. What can you promise? |
| 06–13 | New: sourced 54% card below, then double knock under its last second. | Over half of the workers Atlassian surveyed frequently left meetings unsure about next steps or ownership. |
| 13–19 | V2 05–08: enter Northwind's table. Hold the objective and “Fictional example” label. | Doorknock helps you scope a customer pilot. Here's our fictional partner, Northwind. |
| 19–27 | V2 15–18, 23–26, 27–29: 04, 05, joined by the brass thread. | Standard setup takes an afternoon. One team waited two weeks for custom approval. Which applies here? |
| 27–34 | V2 29–36: compare, pin, View agenda. One audible pin click. | Turn that difference into a question. Both sources travel with it to the agenda. |
| 34–41 | V2 39–41 and 44–48: meeting clock, Interested, working pilot controls. Editorial label “OpenUI · PilotLab” outside UI. | Suppose they're interested. OpenUI puts a working pilot calculator beside the question. |
| 41–49 | V2 48–56: hold shortfall; move Teams from 3 to 2; draft and owner. | Three teams need a hundred and twenty hours. Two fit in eighty. Sam will confirm the plan. |
| 49–56 | V2 56–63: stamp and open letter. Hold two seconds on the owner. | Record the agreement. Review the follow-up. Nothing gets sent automatically. |
| 56–60 | V2 70–73 and New: file opens, wordmark resolves. | Doorknock. Check the plan before you commit. |

## Production notes

- **Research card:** “54% frequently left meetings unclear about next steps or ownership.” Directly underneath: “Atlassian, 2024 · 5,000 knowledge workers surveyed”. Use the [primary source](https://www.atlassian.com/blog/teamwork/page-led-meetings) in the description. No “54% of meetings” or fictitious customer attribution. The card is editorial, not a sixth Northwind source.
- **Continuity:** cut V2's unrelated 50% versus 30% adoption detour. Keep standard setup distinct from approval time. Don't animate a fictional approval or imply the capacity ruler clears that risk. New labels belong on the paper margins, not on top of controls. Do not claim the product sent mail or generated the fictional evidence live.
- **Interface proof:** [composeTable](../../src/lib/table.ts) selects CompareSources, ConversationFork and PilotLab in response to state. The slider and draft are the proof; an AI prompt, live retrieval or a new component is unnecessary. For a technical appendix only, a fresh recording of “View OpenUI” would be needed.
- **Look:** Fraunces and JetBrains Mono. Paper `#f7f1e3`, ink `#25322b`, bottle green `#235742`, brass `#d9a441`, pencil `#a34a2a`. At 1920×1080 fit the original 1280×900 picture without stretching; use side paper for editorial text and controlled detail crops. Never crop both source labels out of a comparison.
- **Sound and access:** reuse the instrumental and desk motifs, not the baked v4 mix. Time knocks, pin, ruler, stamp and fold to the new frames. Leave space around impacts. Re-record only after copy approval. Regenerate selectable captions and SRT against the new take; keep source and fictional labels clear of captions. Check muted on a phone as well as with sound.
- **What to test first:** show only the opening through the first appearance of the workspace to someone new. Ask what decision they face before explaining the product. After the ending, ask why the two accounts differ, what fits and who does what next. If they say “a meeting recorder,” fix the opening before spending on another voice take.
