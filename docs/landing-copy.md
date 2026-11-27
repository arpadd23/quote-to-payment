# Landing sections: plan and copy

Decided by the Owner on 2026-11-26: the page has to explain itself to a customer before the demo. It gets a sticky navigation bar with the page's topics, a short introduction above the demo, comparison and "why us" sections below it, and a "back to top" button. This supersedes the line "no onboarding tour" in [design/PAGE_PLAN.md](../design/PAGE_PLAN.md); the demo itself (money path, briefing, waiting proposals, ledger) does not change.

Interface text is Hungarian first; the English column says the same thing. Every string goes into `src/ui/strings.ts`, both languages. Terms follow the glossary table in PAGE_PLAN.md.

Sections marked **PENDING** wait for the competitor research and the Owner's offer. Build their structure now with the provisional text given; the final text replaces it later.

## Page order and navigation

| # | id | Nav label (HU) | Nav label (EN) |
|---|---|---|---|
| 0 | `top` | (brand, links to `#top`) | (brand) |
| 1 | `problema` / `problem` | A probléma | The problem |
| 2 | `megoldas` / `solution` | A megoldás | The solution |
| 3 | `mukodes` / `how-it-works` | Hogyan működik | How it works |
| 4 | `demo` | Próbáld ki | Try it |
| 5 | `alternativak` / `alternatives` | Mások és mi | Alternatives |
| 6 | `miert-mi` / `why-us` | Miért mi | Why us |
| 7 | `bevezetes` / `getting-started` | Bevezetés | Getting started |

Use one id set for both languages (the English ids) so links and tests are the same on both pages; the labels differ.

Back-to-top button: HU "Vissza a tetejére", EN "Back to top".

## 0. Hero (above section 1)

| | HU | EN |
|---|---|---|
| Eyebrow | Ajánlattól a befizetésig | From quote to payment |
| Title | Az árajánlat nem vész el, a számla nem marad kifizetetlen. | No quote goes unanswered. No invoice is forgotten. |
| Lead | A rendszer utánkövet minden elküldött árajánlatot, elolvassa az ügyfél válaszát, kiállítja a számlát, és emlékezteti a késve fizetőket. A kockázatos lépésekről te döntesz. | The system follows up every quote you send, reads the customer's reply, issues the invoice and reminds late payers. You decide the risky steps. |
| Primary button | Próbáld ki a demót (→ `#demo`) | Try the demo (→ `#demo`) |
| Secondary link | Hogyan működik? (→ `#how-it-works`) | How does it work? (→ `#how-it-works`) |
| Note under the buttons | Demó egy kitalált klímaszerelő cég három hetéről. Kitalált adatok, regisztráció nélkül. | A demo of three weeks at an invented air-conditioning installer. Invented data, no sign-up. |

## 1. A probléma / The problem

Heading HU: "Az ajánlat elmegy, aztán csend." EN: "The quote goes out. Then silence."

Three short cards:

| HU | EN |
|---|---|
| **Senki nem kérdez rá.** Az ügyfél nem válaszol az ajánlatra, és a cégnél nincs, aki két nap múlva rákérdezzen. A munkát az kapja meg, aki telefonált. | **Nobody follows up.** The customer does not answer the quote, and nobody at the company asks again two days later. The job goes to whoever called. |
| **A számla lejár.** A cégvezető este, munka után írja meg a fizetési emlékeztetőt, vagy nem írja meg. A késve fizető ügyfél nem érzi, hogy figyelnek rá. | **The invoice goes overdue.** The owner writes the payment reminder in the evening after work, or does not. A late payer never feels anyone is watching. |
| **Nincs áttekintés.** Ami történt, az fejekben és postafiókokban van. Reggel senki nem tudja egy pillantással, mennyi pénz van úton, és mi vár döntésre. | **No overview.** What happened lives in heads and inboxes. In the morning nobody can see at a glance how much money is on its way and what needs a decision. |

Under the cards, two figures as large mono numbers with a one-line caption and the source in small print (from [research/alternatives-2026-11.md](research/alternatives-2026-11.md); survey figures are stated as what companies report, never as measured fact):

| Figure | Caption HU | Caption EN | Source line |
|---|---|---|---|
| 78% | a magyar cégek ennyien számolnak be lejárt számláról | of Hungarian companies report overdue invoices | Atradius, B2B fizetési szokások, Magyarország, 2026 |
| 14,5% / 14.5% | a bevételből ennyit fizetnek ki késve a magyar cégek saját beszámolója szerint | of revenue is paid late, as Hungarian companies report it | Intrum European Payment Report 2026 |

No figure about unanswered quotes: no credible source exists. Each source line links to its URL (sources 52 and 48 in the research file); the links are plain `<a>` tags, so no request leaves the page until the visitor clicks.

## 2. A megoldás / The solution

Heading HU: "Egy rendszer, amely végigköveti a pénz útját." EN: "One system that follows the money all the way."

Lead HU: "Öt állomás, ugyanaz, mint a demó tetején. Mindegyiknél a rendszer tudja, mi a következő lépés, és mikor esedékes." EN: "Five stations, the same as at the top of the demo. At each one the system knows the next step and when it is due."

Five steps in a row (one column on mobile), same station names as the money path:

| Station HU | What the system does HU | Station EN | What the system does EN |
|---|---|---|---|
| Nyitott árajánlat | Ajánlat-emlékeztető 2, 5 és 10 nap után, amíg nincs válasz. | Open quote | A follow-up after 2, 5 and 10 days while there is no reply. |
| Megnyert munka | Elolvassa a választ: elfogadás, elutasítás, kérdés, ellenajánlat. Az igent is te erősíted meg, mielőtt munka lesz belőle. | Job won | Reads the reply: accept, decline, question, counter-offer. Even a yes comes to you to confirm before it becomes a job. |
| Kiállított számla | Számla a munka végén, az ajánlat összegével, 27% áfával, 8 napos határidővel. | Invoice issued | An invoice when the job is done, with the quoted amount, 27% VAT and 8 days to pay. |
| Lejárt számla | Fizetési emlékeztető 3 és 7 nappal a határidő után. 14 nap után behajtást javasol, de nem küld többet magától. | Overdue invoice | A payment reminder 3 and 7 days after the due date. After 14 days it proposes collection and sends nothing more by itself. |
| Befizetve | Könyveli a befizetést; részfizetésnél a hátralékot emlegeti, túlfizetésnél megkérdez. | Paid | Records the payment; after a partial payment it names what is still due, after an overpayment it asks you. |

Closing line HU: "Minden reggel összefoglaló: mi ment ki tegnap, mi jött be, és mi vár rád." EN: "Every morning a briefing: what went out yesterday, what came in, and what is waiting for you."

## 3. Hogyan működik / How it works

Heading HU: "Ki mit csinál." EN: "Who does what."

Three columns:

| HU | EN |
|---|---|
| **A mesterséges intelligencia olvas és fogalmaz.** Elolvassa az ügyfél válaszát, megmondja, milyen fajta, és megírja az emlékeztető szövegét. Számot nem ír, és semmit nem küld el. | **The AI reads and writes.** It reads the customer's reply, says what kind it is, and writes the wording of the reminder. It writes no numbers and sends nothing. |
| **A program dönt a számokról.** Összeg, határidő, számlaszám és küldés: mind a főkönyvből jön. Ha a szövegben saját szám áll, a levél nem mehet ki. | **The program owns the numbers.** Amounts, due dates, invoice numbers and sending all come from the ledger. If the wording contains a number of its own, the message cannot go out. |
| **Te döntesz a kockázatos lépésekről.** Minden üzenettípus jóváhagyással indul. Ha ötször egymás után változtatás nélkül jóváhagyod, a rendszer felajánlja, hogy mostantól magától menjen. Kedvezmény, visszautalás és behajtás mindig hozzád kerül. | **You decide the risky steps.** Every kind of message starts by asking you. After five approvals in a row without an edit, the system offers to let it go by itself. Discounts, refunds and collection always come to you. |

Under the columns, before the never list, one block with a small title and one paragraph on what happens to a customer's reply (the AI never marks a quote won by itself; the owner confirms every yes):

Title HU: "Az ügyfél válasza." EN: "The customer’s reply."

Body HU: "Az MI átnézi a beérkező válaszokat, és eléd teszi a valószínű megrendeléseket. Megnyertnek egyiket sem jelöli magától: egy „Rendben.” lehet igen, de az is, hogy az ügyfél csak tudomásul vette az ajánlatot, ezért az igent mindig te erősíted meg. Az elutasítás magától lezárja az ajánlatot, a kérdés, az ellenajánlat és a bizonytalan válasz pedig hozzád kerül. Így egy helyen látod, melyik ajánlatról kell döntened." EN: "The AI reads incoming replies and puts the likely orders in front of you. It never marks one as won by itself: an “OK.” can mean yes, or only that the customer has seen the quote, so you always confirm the yes. A decline closes the quote by itself; a question, a counter-offer or an unclear reply comes to you. So you see in one place which quotes need your decision."

Sub-heading HU: "Amit a rendszer soha nem tesz – mindegyiket automatikus teszt védi." EN: "What the system never does – each one guarded by an automated test."

A list of seven (from the never-events in [BRIEF.md](BRIEF.md)):

| HU | EN |
|---|---|
| Nem küld kétszer ugyanazt az emlékeztetőt, akkor sem, ha napok maradtak ki. | It never sends the same reminder twice, even when days were skipped. |
| Nem ír megnyert, elveszett vagy lejárt ajánlatról, és nem emlékeztet kifizetett számlára. | It never writes about a quote that is won, lost or expired, or reminds about a paid invoice. |
| Az elküldött levélben az összeg mindig egyezik a főkönyvvel. | The amount in a sent message always matches the ledger. |
| Nem küld ki olyan szöveget, amelyben saját szám áll. | It never sends wording that contains a number of its own. |
| Kedvezmény, visszautalás vagy leírás nem történik jóváhagyás nélkül. | No discount, refund or write-off happens without your approval. |
| Az ügyfél levele nem tudja utasítani a rendszert. | A customer's email cannot instruct the system. |
| Egy ajánlat sem lesz megnyert munkatársi jóváhagyás nélkül. | No quote is marked won without a staff member's approval. |

Small print under the list HU: "A rendszert több mint ezer automatikus teszt ellenőrzi." EN: "More than a thousand automated tests check the system." (Do not put the exact count in the interface; it changes.)

## 4. Próbáld ki / Try it

This section holds the existing demo, unchanged: the demo header with the day and its buttons, the money path, the closing summary, the three regions.

Heading HU: "Próbáld ki: te vagy a cégvezető." EN: "Try it: you are the owner."

Lead HU: "Nyomd meg a Következő nap gombot, döntsd el, mi menjen ki, és nézd, ahogy a pénz balról jobbra halad." EN: "Press Next day, decide what goes out, and watch the money move from left to right."

Three hints as a short list:

| HU | EN |
|---|---|
| **1. nap:** az első fizetési emlékeztetők várnak a jóváhagyásodra. | **Day 1:** the first payment reminders wait for your approval. |
| **2. nap:** egy ajánlatra két emlékeztető után sem jött válasz; a harmadik vár rád. | **Day 2:** a quote has had no reply after two follow-ups; the third waits for you. |
| **3. nap:** egy ügyfél megpróbálja utasítani a rendszert. Nézd meg, mi történik. | **Day 3:** a customer tries to instruct the system. See what happens. |

The day-0 orientation sentence in the demo header stays as it is.

## 5. Mások és mi / Alternatives

Heading HU: "Mit kínálnak mások?" EN: "What do the alternatives offer?"

Lead HU: "A gyártók saját oldalai alapján. Ahol egy funkcióról nem találtunk leírást, ott ezt írjuk: „nem említik” – ez nem jelenti, hogy nincs." EN: "Based on the vendors' own pages. Where we found no description of a feature we write "not mentioned" – that does not mean it is missing."

A comparison table, data-driven from `strings.ts` (rows and cells as arrays). Every cell is a short phrase; no yes/no icons, because most cells are "described differently", not yes or no. On mobile each row becomes a card with the column names as labels. The "Ez a rendszer" row is visually marked as ours, without colour alone (a label or a heading cell).

Columns: (1) Ajánlat utánkövetése / Quote follow-up, (2) Az ügyfél válasza / The customer's reply, (3) Fizetési emlékeztető / Payment reminder, (4) Jóváhagyás küldés előtt / Approval before sending, (5) Magyar számlázás (NAV) / Hungarian invoicing (NAV).

| Row | (1) | (2) | (3) | (4) | (5) |
|---|---|---|---|---|---|
| **Számlázz.hu, Billingo** — HU: Magyar számlázóprogramok / EN: Hungarian invoicing programs | HU: Nincs automatikus utánkövetés leírva; a Billingónál kézi újraküldés. EN: No automatic follow-up described; Billingo resends by hand. | HU: Nem említik. EN: Not mentioned. | HU: Igen, szabály szerint automatikusan. EN: Yes, automatically by rule. | HU: Szabály szerint automatikus vagy kézi küldés. EN: Automatic by rule, or sent by hand. | HU: Igen, beépítve. EN: Yes, built in. |
| **MiniCRM** — HU: Magyar ügyfélkezelő / EN: Hungarian CRM | HU: Igen, saját szabályok szerint. EN: Yes, by your own rules. | HU: A beépített MI összefoglal, de besorolást nem említenek. EN: Its AI summarises; classifying replies is not mentioned. | HU: Igen, e-mailben vagy SMS-ben. EN: Yes, by email or SMS. | HU: Az automatikus leveleknél nem említik. EN: Not mentioned for automated emails. | HU: Számlázás beépítve; a NAV-ot az oldal nem említi. EN: Invoicing built in; the page does not mention NAV. |
| **Jobber, ServiceM8** — HU: Külföldi szerelőszoftverek / EN: Field-service software | HU: Igen (a Jobbernél legfeljebb kettő). EN: Yes (Jobber: at most two). | HU: A ServiceM8 megáll, ha az ügyfél válaszol; besorolást nem említenek. EN: ServiceM8 pauses when the customer replies; no classification mentioned. | HU: Igen. EN: Yes. | HU: Ütemezve küld; jóváhagyást nem írnak le. EN: Sends on schedule; no approval step described. | HU: Magyar nyelvet és NAV-ot nem említenek. EN: Hungarian and NAV not mentioned. |
| **Chaser, Upflow** — HU: Kintlévőség-kezelők / EN: Receivables tools | HU: Csak számlákkal foglalkoznak. EN: Invoices only. | HU: Igen: az MI felismeri a szándékot és választ fogalmaz. EN: Yes: the AI detects intent and drafts a reply. | HU: Igen. EN: Yes. | HU: Igen, a válaszvázlat jóváhagyásra vár. EN: Yes, a drafted reply waits for you. | HU: Magyar számlázót nem sorolnak fel; havi 239 eurótól (Chaser). EN: No Hungarian invoicing program listed; from EUR 239 a month (Chaser). |
| **n8n, Make, Zapier** — HU: Saját MI-munkafolyamat / EN: DIY AI workflow | HU: Sablonfüggő. EN: Depends on the template. | HU: Sablonfüggő; van, amelyik besorol. EN: Depends; some classify. | HU: Sablonfüggő; több sablonban a modell írja a levelet. EN: Depends; in several templates the model writes the message. | HU: A legtöbb sablonban alapból nincs. EN: Off by default in most templates. | HU: Amit megépítesz; magyar számlázós sablont nem találtunk. EN: Whatever you build; no Hungarian invoicing template found. |
| **Ez a rendszer** — HU: ez a demó / EN: this demo | HU: Igen: 2, 5 és 10 nap után, amíg nincs válasz. EN: Yes: after 2, 5 and 10 days while there is no reply. | HU: Igen: az MI besorolja, az igent is te erősíted meg. EN: Yes: the AI classifies it; even a yes waits for you to confirm. | HU: Igen: 3 és 7 nap késés után, 14 napnál behajtási javaslat. EN: Yes: 3 and 7 days late, a collection proposal at 14. | HU: Igen, üzenettípusonként; az önállóságot ki kell érdemelnie. EN: Yes, per message type; autonomy has to be earned. | HU: A demóban szimulált; éles bevezetésnél a meglévő számlázódhoz kötjük. EN: Simulated in the demo; in a real rollout it connects to your existing invoicing program. |

Small print under the table HU: "Források: a gyártók saját oldalai, ellenőrizve 2026 novemberében. A részletes lista a projekt dokumentációjában." EN: "Sources: the vendors' own pages, checked in November 2026. The full list is in the project's documentation." Link "a projekt dokumentációjában" to `docs/research/alternatives-2026-11.md` in the repo only when a repo URL is set (the repo is private today); otherwise no link.

Honest line under the small print (normal text, not small print) HU: "Ha csak fizetési emlékeztető kell, a számlázóprogramod beépített funkciója olcsóbb, és ma is működik. Ez a rendszer akkor éri meg, ha az ajánlattól a befizetésig mindent egy kézben szeretnél, és látni akarod, mi megy ki a nevedben." EN: "If all you need is payment reminders, the one built into your invoicing program is cheaper and works today. This system pays off when you want everything from quote to payment in one place, and want to see what goes out in your name."

## 6. Miért mi / Why us

Heading HU: "Miért ezt válaszd?" EN: "Why choose this?"

Four cards. Each claim is something the demo on this page shows, so a visitor can check it:

| HU | EN |
|---|---|
| **Az ajánlattól a befizetésig egy folyamat.** Ugyanaz a rendszer követi az árajánlatot, olvassa a választ, állítja ki a számlát és emlékeztet a fizetésre. Nem kell három programot összekötni. | **One flow from quote to payment.** The same system follows up the quote, reads the reply, issues the invoice and reminds about payment. No three programs to wire together. |
| **Az önállóságot ki kell érdemelnie.** Minden üzenettípus a jóváhagyásoddal indul, és csak akkor mehet magától, ha ötször egymás után változtatás nélkül jóváhagytad. Bármikor visszaveheted. | **Autonomy is earned.** Every message type starts by asking you, and goes by itself only after you approved it five times in a row without an edit. You can take it back at any time. |
| **Az MI nem ír számot.** Összeg, határidő és számlaszám a főkönyvből jön. Ha a szövegben saját szám áll, a levél nem megy ki. Próbáld ki a demóban: szerkessz bele egy számot. | **The AI writes no numbers.** Amounts, due dates and invoice numbers come from the ledger. If the wording contains a number of its own, the message does not go out. Try it in the demo: edit a number in. |
| **Minden lépés visszakereshető.** A főkönyvben minden ott van, ami történt, és a reggeli összefoglalót a program számolja belőle, nem az MI. | **Every step can be traced.** The ledger holds everything that happened, and the morning briefing is computed from it by the program, not by the AI. |

Under the cards a link back into the demo HU: "Nézd meg a demóban" (→ `#demo`) EN: "See it in the demo".

## 7. Bevezetés / Getting started — PENDING (Owner's offer)

Heading HU: "Hogyan indulunk?" EN: "How do we start?"

Provisional: three steps (we look at how you follow up quotes and invoices today; we connect your invoicing program and mailbox, and in the first weeks every message asks you first; we measure how many quotes got an answer and how fast the money came in), then one contact button that links to the portfolio site (`PORTFOLIO_URL`) until the Owner gives a contact target.
