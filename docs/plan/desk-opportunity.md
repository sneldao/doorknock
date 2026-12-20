# Who would pay to check a pilot before promising it?

Commercial assessment | US, USD | 19 Dec 2026 | [Evidence](desk-evidence.md) · [Positioning](desk-positioning.md)

**Start with sales engineers who scope customer pilots at software vendors and integration firms.** The best prospect can show us a proposal, a delivery constraint and a customer conversation where they had to reconcile them. The biggest risk is that a shared document and a spreadsheet are already good enough.

## Buyer and occasion

| Segment | Trigger and likely buyer (hypotheses) | Priority |
| --- | --- | --- |
| Sales engineering / technical presales | Customer asks to expand a trial. Sales engineer prepares the answer; presales manager may fund it; delivery lead checks assumptions. | First. The visible scope decision matches a [documented job task](https://www.onetonline.org/link/summary/41-9031.00). Screen for at least two pilot-scoping calls a month, not just the job title. |
| Implementation / customer success | Handoff exposes an approval dependency; head of implementation owns staffing. | Interview as the other side of the same deal. Test whether they should initiate the decision instead. Don't count them twice. |
| Partnerships / founder-led sales | New integration partner, no shared account history; founder or BD lead can try it directly. | Good design partners; irregular use may favor a per-pilot fee. |
| Consulting teams | Scope negotiation or change order; engagement lead owns margin. | Next if reusable assumptions matter. Confidentiality and client-specific models raise adoption costs. |
| Founder fundraising | Investor diligence or a first pitch; founder buys. | Defer. Research fits, repeated staffing decisions fit less well. |

US scope is a measurement choice, not a geographic product restriction. No customer interviews, conversions or contracts are implied.

## Count people who might run the workflow

Use one potential paid host per job, **not** every attendee. May 2025 US Bureau of Labor Statistics [OEWS profile, Sales Engineers, 41-9031](https://data.bls.gov/oesprofile/?areas=INDUSTRY%2CSTATE%2CMSA&major_group=410000&measure=01&occupation=419031&year=2025), annual employment series:

| Observed input | Jobs | Interpretation |
| --- | ---: | --- |
| [Computer systems design and related services, 5415](https://api.bls.gov/publicAPI/v2/timeseries/data/OEUN000000054150041903101?startyear=2025&endyear=2025) | 9,650 | Includes roles outside customer pilot work. |
| [Software publishers, 5132](https://api.bls.gov/publicAPI/v2/timeseries/data/OEUN000000051320041903101?startyear=2025&endyear=2025) | 3,220 | Separate employer industry, same occupation. |
| [All US industries](https://api.bls.gov/publicAPI/v2/timeseries/data/OEUN000000000000041903101?startyear=2025&endyear=2025) | 51,790 | Context only. Includes both rows above; never add it to them. |

The two industries give **12,870 jobs**, not unique buyers or firms. They omit people doing similar work under other occupational codes. Industry estimates have sampling error; these are not account lists. At a **hypothetical $15/month**, even 100% of those jobs paying for a year would be **$2,316,600**. This is a narrow pricing ceiling under those assumptions, not TAM or a forecast. It's enough to justify a cheap test, not a large standalone market claim.

`Annualized subscription value = round(12,870 × share with recurring need × paying share of those) × monthly price × 12`

| Sensitivity only | Recurring need | Paying share | Price/month | Paid hosts | Annualized value |
| --- | ---: | ---: | ---: | ---: | ---: |
| Low | 10% | 5% | $10 | 64 | $7,680 |
| Working case | 25% | 10% | $15 | 322 | $57,960 |
| High | 40% | 20% | $25 | 1,030 | $309,000 |

Only the job counts are measured. The high row intentionally stacks favorable assumptions. No time horizon, churn, procurement delays, usage costs or acquisition costs are modeled. The paying share includes reach, trial and retention; even 10% of suitable US hosts is a demanding assumption. A more immediate target: five teams with three paying hosts each at $15 would be **$225/month**. Do not use workplace survey percentages as adoption multipliers.

## What buyers already have

Official product materials checked 19 Dec 2026. These describe capabilities and posted prices, not market shares, paid adoption or a head-to-head trial.

| Substitute | Why a buyer could stay | What to test against it |
| --- | --- | --- |
| [Confluence meeting template](https://www.atlassian.com/software/confluence/templates/meeting-notes) + spreadsheet | Agenda, decisions, owners and deadlines; a sheet can already calculate effort. Often already available. | Can a host find the source behind a question, change scope and update the follow-up with fewer discrepancies? This is the primary control. |
| [ChatGPT deep research](https://openai.com/index/introducing-deep-research/) and [Record](https://help.openai.com/en/articles/11487532-chatgpt-record) | Sourced reports; on supported setups, transcripts, decisions and follow-ups. A skilled user can prompt for alternatives. | Compare editing an assumption directly with re-prompting and checking the latest answer. Does the host prefer a persistent control? |
| [Granola](https://www.granola.ai/) | Calendar-based external meeting briefs, notes and cross-meeting chat. [Business lists $14/user/month](https://www.granola.ai/pricing). | Is checking what can be promised worth another step after a good brief? |
| [Otter](https://otter.ai/pricing) | Live transcription and meeting workflows. Pro lists $16.99/user monthly before promotions. | Watch a call where recording is inappropriate. Does the host still value an evidence desk without a transcript? |
| [Gong](https://help.gong.io/docs/get-ready-for-meetings-with-ai-powered-meeting-prep) | Prior activity, tailored questions and, with Enable, Dry run rehearsal. The closest challenge to a broad “prep and rehearse” claim. | Compare an account with little history and two supplied excerpts. Is the capacity check useful enough to switch windows? |
| [Dock sales pilot template](https://www.dock.us/templates/sales-pilot) | Shared success criteria, milestones and a mutual action plan with owners and dates. Stronger fit for running the entire pilot with a buyer. | Try Doorknock *before* the plan goes to the buyer. If duplicate entry kills use, test a handoff rather than building another portal. |

**Pricing experiment:** keep the example and local preparation usable without a subscription. First test a facilitated, single-host workflow at $15 per active host/month. At the [wage benchmark](desk-evidence.md#what-a-misunderstanding-might-cost), that is about 15 minutes of wage time per month, not proof of ROI. For infrequent users test $25 per scoped pilot instead, not in addition. These are proposals, not existing plans. Compare actual repeat use and payment, not stated enthusiasm. Validate rights to charge for any future third-party research separately.

## What would change the decision

1. **Find the problem.** Recruit six sales engineers and four delivery leads from at least five firms through warm introductions or presales communities. Ask for the last two scoping calls, including one that went well. “What changed after the call? Where was that detail beforehand? Who had to redo what?” Request only consented, redacted examples. If fewer than four can show a missed constraint that changed a commitment, reconsider the segment before adding features.
2. **Compare workflows.** Give hosts two comparable fictional cases in alternating order: their current notes + spreadsheet versus Doorknock. Change the hidden dependency and numbers between cases. Record preparation time, whether they ask about the dependency unprompted, whether the proposed scope fits, and whether a colleague can identify the action and owner the next day. A smaller pilot is not automatically better. A reasoned deferral can be the right answer.
3. **Test repeat demand.** Invite five qualified teams to try two eligible calls over 30 days. Look for three returning without reminders and two budget holders agreeing to a paid next month at the quoted rate. Count actual payments separately from verbal intent. Track teams without a second eligible call separately from deliberate abandonment. These are proposed decision thresholds, not study results.
4. **Decide.** No second call: test per-pilot pricing. Frequent calls but no return: investigate entry effort and existing tools. Repeat use but no buyer: investigate budget or bundling. A buying team asking to add delivery leads is a reason to measure an adjacent market, not to extrapolate it today.

Use approved sample inputs first. Browser-profile storage is visible to others using that profile; there is no shared customer room, access control for a saved local meeting, CRM writeback or automatic email dispatch in this flow. If teams require those before a trial, record that as a blocker. Keep product validation separate from film comprehension.
