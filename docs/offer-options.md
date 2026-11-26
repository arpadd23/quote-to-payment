# Offer options: draft for the Owner's decision (2026-11-26)

Drafted by a subagent from [BRIEF.md](BRIEF.md), [landing-copy.md](landing-copy.md) and the two research files. **Nothing here is decided.** Prices marked EST are estimates with no source. Source numbers [R#] refer to [research/alternatives-2026-11.md](research/alternatives-2026-11.md); [RI] to [research/hungarian-invoicing-and-reminders.md](research/hungarian-invoicing-and-reminders.md).

## Price anchors

| Alternative | Price | Source |
|---|---|---|
| Billingo plans / reminders | 0 – 3,999 HUF + VAT a month; reminders free in every plan | [R6][R7] |
| Billingo API add-on (to create invoices) | from 1,999 HUF + VAT a month | [RI] |
| Számlázz.hu plans / Számla Agent API | 0 – 3,790 HUF + VAT a month / from 2,690 HUF + VAT | [R2][RI] |
| Chaser | from EUR 239 a month (about 95,000 HUF; rate EST) | [R32] |
| ServiceM8 / Jobber | 0 – 149 USD / from 29 USD a month; no Hungarian or NAV mention | [R25][R28] |
| Hungarian freelance developer | 8,000 – 15,000 HUF an hour (weak source) | web |

If a customer only wants payment reminders, Billingo or Számlázz.hu is cheaper and works today. Anything above about 4,000 HUF a month must be justified by quote follow-up, reply reading, per-message approval, the morning briefing and a Hungarian-speaking operator.

## Three options, lowest commitment first

| | 1. Shadow run (4 weeks) | 2. Paid pilot, every message asks first (8 weeks) | 3. Full operation, earned autonomy |
|---|---|---|---|
| Customer gets | Morning briefing email, ready-to-copy drafts, **nothing is sent**; at the end a count of what would have gone out | Follow-ups and reminders as Proposals, sent from the customer's own mailbox only after approval; replies read by the model; briefing; count report at week 8. **No invoice creation** (read-only invoicing key) | Everything in 2; message types can earn autonomy; optional invoice creation via API; hosting, model costs to a cap, monitoring, monthly report |
| Owner builds | EU server, database, daily run, read-only Billingo adapter, briefing email; optionally no model at all | + mailbox adapter, approval interface **with login**, model integration with the number guard, **measured model run on the customer's anonymised replies**, monitoring | + invoice-creation adapter, storno path, backups, data export, on-call |
| Delivery (EST) | 2–3 weeks build + 4 weeks run | 4–6 weeks build + 8 weeks pilot | 2–4 weeks after the pilot |
| Price (EST) | 90,000 – 150,000 HUF + VAT one-off | 200,000 – 350,000 HUF + VAT one-off, credited toward option 3 | Setup 350,000 – 600,000 HUF + VAT minus credit, then 29,000 – 49,000 HUF + VAT a month, 3-month minimum |
| Main risk | Customer stops at "interesting"; low revenue | Approval fatigue; double reminders if the invoicing program's own reminders stay on; reminders on paid-but-unmarked invoices; build underpriced (real hours ≈ 320,000 – 900,000 HUF, EST) | Lock-in to a one-person provider; system-created invoices are legal documents; ongoing duty |

**Recommended entry:** option 2 with option 1 folded in as its first two weeks (baseline counts, the model test on anonymised real replies, checks that built-in reminders are off and "paid" status is reliable), then six weeks live with every message requiring approval. No promise of results: the deliverable is the count report.

## What to measure in the pilot (counts with n, "x of y", medians)

- Baseline from the previous 8–12 weeks: invoices issued, paid late, median days late; outstanding total on day 1; quotes sent, how many got a reply, how many were followed up by hand.
- During: Nudges and Reminders proposed / approved unchanged / edited / rejected per Category; Replies by kind; **Readings the customer corrected** (the honest model-error count); Wordings blocked by the number guard; never-event checks reported even at 0; replies after a Nudge; payments after a Reminder; outstanding total on the last day; model and server cost; self-reported daily approval minutes.
- Print with results: small numbers do not prove cause; seasonality; publish only with written consent.

## Proposed copy for landing section 7 (not yet adopted)

CTA: a link to the Owner's own contact page (no third-party request, no address in the public source); `mailto:` with a subject only as a fallback.

| | HU | EN |
|---|---|---|
| Heading | Hogyan indulunk? | How do we start? |
| Lead | Próbaidővel kezdünk, amelyben minden levél előbb hozzád kerül. A végén számokban látod, mi történt. | We start with a trial in which every message comes to you first. At the end you see in numbers what happened. |
| Step 1 | **Megnézzük, hogyan dolgozol ma.** Egy beszélgetésben átnézzük, hogyan követed az árajánlatokat és a számlákat, és melyik számlázóprogramot használod. Ebből kiderül, megéri-e belevágni. | **We look at how you work today.** In one conversation we go through how you follow up quotes and invoices and which invoicing program you use. That tells us whether it is worth starting. |
| Step 2 | **Összekötjük a számlázóddal és a postafiókoddal.** A próbaidő alatt minden ajánlat-emlékeztető és fizetési emlékeztető a jóváhagyásodra vár. Magától semmi nem megy ki. | **We connect your invoicing program and your mailbox.** During the trial every quote follow-up and payment reminder waits for your approval. Nothing goes out by itself. |
| Step 3 | **A végén megszámoljuk, mi történt.** Hány emlékeztető ment ki, hányra jött válasz, hány számlát fizettek ki, és hányszor kellett javítanod a rendszert. Ebből döntöd el, folytatjuk-e. | **At the end we count what happened.** How many reminders went out, how many got an answer, how many invoices were paid, and how often you had to correct the system. You decide from that whether we continue. |
| Button | Beszéljünk a bevezetésről | Talk about getting started |
| After the click | A gomb a kapcsolatfelvételi oldalamra visz. Írd meg, melyik számlázóprogramot használod, és nagyjából hány árajánlatot küldesz havonta; [két munkanapon belül] válaszolok. | The button takes you to my contact page. Tell me which invoicing program you use and roughly how many quotes you send a month; I reply within [two working days]. |

## Checklist before the first customer ([L] lawyer, [A] accountant)

1. The Owner's own tax form and VAT status, which decides whether prices read "+ ÁFA" [A]. The drafter flagged a year-end deadline for the 2027 choice; verify with NAV.
2. Service contract with scope, term, price, credit, termination and a liability cap; consider professional liability insurance [L].
3. Data processing agreement (GDPR Art. 28), subprocessor list (host, model provider), EU hosting, breach notice; check the model provider's own DPA and retention terms [L].
4. The customer's side: privacy notice; whether a quote follow-up email to a consumer counts as direct marketing needing consent (not verified) [L].
5. Liability for a wrong message: the customer is the sender and every approval is a recorded Decision; the Owner is liable for system defects up to the cap [L].
6. Data ownership, export (CSV/JSON), deletion within 30 days, no portfolio use without written consent [L].
7. How to stop: one email or call, same working day; the customer can revoke keys themselves; a global send switch; keys deleted at the end.
8. Pilot preconditions: built-in reminders off, reliable "paid" status, read-only key where possible, credentials never by email or chat.
9. A measured model run before the first live Reading.

## Questions for the Owner

1. Where do the first customer's quotes live (Billingo, Számlázz.hu, Word/PDF by email)? Amounts must come from a structured source.
2. Which invoicing program and which mailbox (Gmail, Microsoft 365, IMAP) does the target customer use? Build that one adapter first.
3. How much unpaid build time goes into the first customer, and is a price published on the page?
4. A recurring operations business (option 3) or project work that ends with a handover?
5. Is there a first candidate, and when? A winter pilot at an air-conditioning installer has few quotes; a heating or heat-pump firm now, or plan for March?
