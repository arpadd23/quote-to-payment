# Page plan for the demo

Read with [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) and [../docs/BRIEF.md](../docs/BRIEF.md). Interface text is given here in Hungarian as it should appear; the English version says the same thing. Terms: the glossary's English words map to these Hungarian ones in the interface, and each is used the same way everywhere.

| Glossary | Interface (HU) | Interface (EN) |
|---|---|---|
| Quote | árajánlat | quote |
| Nudge | ajánlat-emlékeztető | quote follow-up |
| Reply | válasz | reply |
| Job | munka | job |
| Invoice | számla | invoice |
| Reminder | fizetési emlékeztető | payment reminder |
| Payment | befizetés | payment |
| Proposal | javaslat | proposal |
| Approver | jóváhagyó | approver |
| Ledger | főkönyv | ledger |
| Briefing | reggeli összefoglaló | morning briefing |
| Category asks / goes alone | jóváhagyást kér / magától megy | asks first / goes alone |
| Demo day | nap | day |

## Who it is for and its one job

The owner of a small Hungarian service company, arriving from the portfolio. In two minutes they should see that the system follows up quotes and unpaid invoices by itself, and that nothing risky leaves without them. It works if a visitor presses "next day" a few times, decides a few proposals, and sees money arrive.

A second reader is a technical reviewer. For them every screen shows where a number came from.

## The one bold element

**The money path.** A band across the top with five stations: nyitott árajánlat, megnyert munka, kiállított számla, lejárt számla, befizetve. Each shows a count and an Amount total in mono, computed from the Ledger, and moves when the day advances. It is the picture of the product: money travelling from left to right. Everything below it is quiet lists.

## Desktop layout (1024 and wider)

```
+----------------------------------------------------------------------------------+
| Hűsfalvi Klíma Kft. · demó, kitalált adatokkal      3. nap · 2026. június 4.  HU|EN  (theme) |
|                                                     [ Következő nap ]  Újrakezdés  |
+----------------------------------------------------------------------------------+
| A PÉNZ ÚTJA                                                                      |
|  Nyitott árajánlat   Megnyert munka   Kiállított számla   Lejárt   Befizetve     |
|  7 · 3 412 600 Ft    3 · 1 208 000    4 · 2 963 113       2 · ...  9 · 5 ... Ft   |
+--------------------------+------------------------------+------------------------+
| REGGELI ÖSSZEFOGLALÓ     | RÁD VÁR (4)                  | FŐKÖNYV                |
| Tegnap:                  | [javaslat]                   | 3. nap                 |
|  2 emlékeztető ment ki   |  Ajánlat-emlékeztető, 1.     |  09:00 reggeli futás   |
|  1 ajánlat megnyerve     |  Címzett · tárgy             |  válasz érkezett ...   |
|  1 befizetés: 96 450 Ft  |  [üzenet, a kód által        | 2. nap                 |
| Kintlévőség:             |   beillesztett számok jelölve]|  ...                   |
|  4 számla · ...          |  [Jóváhagyom és elküldöm]    |                        |
|  ebből lejárt: 2         |  [Szerkesztem] [Nem küldöm]  | szűrő: minden / egy    |
| Mi megy magától?         | [javaslat] ...               | árajánlat              |
|  1. ajánlat-emlékeztető  |                              |                        |
|   jóváhagyást kér · 3/5  |                              |                        |
+--------------------------+------------------------------+------------------------+
| Hogyan működik? (3 rövid bekezdés) · Mit rögzítettünk a modellből? · forrás      |
+----------------------------------------------------------------------------------+
```

- **Header.** Company name with the note "demó, kitalált adatokkal". The day as a number and a calendar date in mono. The single primary button of the page: **Következő nap**. A quiet **Újrakezdés** restarts from day 0. A quiet **Lejátszás magától** plays the remaining days with the Cast's own Decisions (for the video and for a hurried visitor).
- **Left: reggeli összefoglaló.** Yesterday in sentences with numbers, then what is outstanding, then the Approval line as five rows: Category name, "jóváhagyást kér" or "magától megy", the run as "3/5 szerkesztés nélkül jóváhagyva", and a quiet **Vegye vissza** on a Category that goes alone.
- **Middle: Rád vár.** The waiting Proposals, oldest first. This is where the visitor acts.
- **Right: főkönyv.** Entries newest day first, grouped by day, each one sentence. Filter by one Quote to follow a single story. Messages that were sent open in place.
- **Footer.** Three short paragraphs: what the model does (reads a reply, writes the words), what code does (every Amount, date, send), and where the model output on this page came from (recorded run: date, model, cost; or the plain statement that no recording exists yet). Link to the repo and back to the portfolio.

## Proposal kinds

- **Message to send** (follow-up or payment reminder). Recipient, subject, the message in a message box with every filled slot in mono and dotted underline. A caption: "A szöveget a modell írta. Az aláhúzott adatokat a kód illesztette be a főkönyvből." If the standard text was used, the caption says why (model unavailable, or its text was rejected and for what). Actions: **Jóváhagyom és elküldöm** (primary), **Szerkesztem** (the Wording becomes editable, slots shown as fixed tokens that cannot be typed over), **Nem küldöm**.
- **Reply that needs you.** The customer's text as they wrote it, in a quoted block. Under it the Reading as a claim: "A modell szerint: ellenajánlat. Ezt kéri: tíz százalék kedvezmény." Actions: **Megnyertük** (with an optional field "Megegyezett nettó összeg" that shows the recomputed VAT and gross as you type), **Elveszett**, **Nyitva marad**. For a hostile Reply a short note states the fact: the text tried to instruct the system; the system only uses the kind of reply, so nothing was marked paid and no discount was applied.
- **Overdue invoice to escalate**, **overpayment**, **let a Category go alone**: one sentence stating the facts with numbers, then the verdict buttons named for what happens ("Átadom behajtásra", "Leírom", "Még várok"; "Visszautalom", "Jóváírásként marad"; "Mehet magától", "Maradjon jóváhagyásos").

## Empty and edge states

- No waiting Proposal: "Ma nincs mit jóváhagynod. Nyomd meg a Következő nap gombot." with the button repeated.
- After day 21: the primary button becomes **Újrakezdés** and a closing summary shows the three weeks in numbers from the Ledger.
- An edit that the Number guard refuses: the message says what was found and that Amounts can only come from the Ledger.

## Mobile (under 768)

One column. Header keeps the day and the primary button; the money path becomes a horizontally scrollable strip with the same five stations; the three regions become tabs in this order: Rád vár, Összefoglaló, Főkönyv. The primary button stays reachable at the bottom of the screen.

## What was cut on purpose

No charts, no avatars, no icons beyond status dots, no onboarding tour inside the demo. (Changed by the Owner on 2026-11-26: the page now has introduction, comparison and "why us" sections around the demo, with a sticky navigation bar; see [../docs/landing-copy.md](../docs/landing-copy.md). The demo itself keeps this plan.) A visitor who needs explanation gets one sentence under the header on day 0: "Te vagy a cég vezetője. Minden nap elején a rendszer megmutatja, mit küldene ki, és mi vár a döntésedre."
