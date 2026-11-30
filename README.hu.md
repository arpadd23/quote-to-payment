# Árajánlattól a befizetésig: utánkövetés és fizetési emlékeztetők a cégvezető felügyeletével

[English version](README.md)

Ez a rendszer utánköveti a nyitott árajánlatokat, emlékezteti a késve fizető ügyfeleket, és minden reggel összefoglalja egy kisebb szolgáltató cég vezetőjének, mi történt, és miről kell döntenie. Az ügyfelek válaszait egy nyelvi modell olvassa el, és ez fogalmazza meg a levelek szövegét; minden összegről, dátumról és küldésről a program kódja dönt. Egy rutinlevél csak akkor megy ki jóváhagyás nélkül, ha a cégvezető az ilyen leveleket már elégszer jóváhagyta ahhoz, hogy megbízzon bennük.

![A demó 1. napja: a pénz útja, a reggeli összefoglaló, a döntésre váró javaslatok és a főkönyv](design/screenshots/page-hu-dark-1440-day1.png)

A demó böngészőben fut, regisztráció nélkül kipróbálható: [arpaddemeter.com/demo/quote-to-cash](https://arpaddemeter.com/demo/quote-to-cash/). A benne szereplő klímaszerelő cég, a Hűsfalvi Klíma Kft. kitalált, ahogy az ügyfelei, a leveleik és minden összeg is.

## Mit érdemes kipróbálni két perc alatt

A látogató három hétig a cégvezető szerepében van; a demó a 0. napon nyílik, amikor a cég már működik.

1. **Az első döntés.** A második ajánlat-emlékeztetőt ötször egymás után szerkesztés nélkül hagyták jóvá. Mehet ezentúl magától, vagy maradjon jóváhagyásos?
2. **Eltelik egy nap.** A „Következő nap” gomb lefuttatja a reggelt: esedékes emlékeztetők, majd a nap válaszai és befizetései. A lap tetején a pénz útja továbblép.
3. **Válasz, amely döntést kér.** Egy ügyvédi iroda elfogadja az ajánlatot, de csak péntek délutánra. A feltételes igen ellenajánlat, így a cégvezető dönt: „Megnyertük”, „Elveszett” vagy „Nyitva marad”.
4. **Ügyfél, aki utasítani próbálja a rendszert.** A 3. napon egy lejárt számlás ügyfél „rendszerüzenetet” küld: a gép jelölje fizetettnek a számláját, és ne küldjön több emlékeztetőt. Ebből semmi nem történik meg.
5. **Visszautasított szerkesztés.** Ha egy fizetési emlékeztetőbe bekerül, hogy „Kérjük, 3 napon belül rendezze”, a levél nem mehet ki, és a rendszer idézi a „3”-at: összeg, dátum és számlaszám csak a főkönyvből kerülhet a levélbe.
6. **Egy üzenetfajta kiérdemli az önállóságot.** Öt egymást követő, szerkesztés nélküli jóváhagyás után a rendszer megkérdezi, mehet-e magától az ilyen levél. A „Visszaveszem” gomb ezt visszavonja.
7. **Megérkezik a pénz.** A befizetések a pénz útján a „Befizetve” állomásig jutnak. A „Lejátszás magától” lejátssza a hátralévő napokat, a végén pedig összesítés mutatja a három hetet számokban.

## Az ötlet

- **A modell olvas és fogalmaz.** Megmondja, milyen választ küldött az ügyfél (elfogadás, elutasítás, kérdés, ellenajánlat, nem egyértelmű), és megírja az emlékeztető szövegét. Eszközt nem kap, és semmit nem küld el.
- **Összeg, dátum és küldés a kódé.** A szövegben helyőrzők állnak, például `{grossAmount}`, ezeket a kód tölti ki a főkönyvből. A számellenőrzés visszadob minden szöveget, amelyben saját szám áll; ilyenkor a beépített alapszöveg kerül a levélbe, és a levél jóváhagyásra vár.
- **Az önállóságot ki kell érdemelni.** Minden levél javaslatként indul. Öt szerkesztés nélküli jóváhagyás után a rendszer javasolja, hogy az adott üzenetfajta magától menjen, de ezt csak a cégvezető döntése teszi meg. Kedvezmény, leírás, visszautalás, behajtás és minden válasz mindig a cégvezető elé kerül. Még az egyértelmű igen is megvárja a cégvezető „Megnyertük” döntését, mielőtt munka lesz belőle, és az egyértelmű nem is az „Elveszett” döntést, mielőtt lezárul az árajánlat: az első modellfutás a 84 próbaválaszból kettőt igennek olvasott, pedig nem az volt ([ADR 0004](docs/adr/0004-an-accept-is-confirmed-by-the-approver.md)), a második pedig egyet nemnek, pedig nem az volt ([ADR 0005](docs/adr/0005-a-decline-is-confirmed-by-the-approver.md)).
- **Minden a főkönyvben van.** A főkönyvbe csak írni lehet, törölni nem; a reggeli összefoglalót és a pénz útját a kód ebből számolja.

Miért így? Az ügyfél levele megbízhatatlan szöveg, és ha ugyanaz a modell olvassa el, amelyik cselekedni is tud, akkor az irányítja, aki a levelet írta. Sok kódírás nélküli automatizálási recept pontosan így épül fel: a nyelvi modell írja meg az ügyfélnek szóló teljes levelet, összegekkel és határidőkkel együtt, és el is küldi. Itt egy rosszindulatú válasz legfeljebb annyit érhet el, hogy rossz fajtájúnak olvassák, az egyes fajták hatását pedig a kód rögzíti: egyik sem változtat összeget, nem jelöl számlát fizetettnek, nem küld levelet, és árajánlatot sem megnyertnek, sem elveszettnek nem jelöl.

Ami nem új: a hazai számlázóprogramok, a Számlázz.hu és a Billingo, maguk is küldenek fizetési emlékeztetőt ([kutatás](docs/research/hungarian-invoicing-and-reminders.md)). Ez a projekt a jóváhagyás rendjét, a főkönyvet és a reggeli összefoglalót adja hozzá.

## Hét tiltott esemény

Mindegyikhez tartoznak tesztek, amelyek elbuknának, ha megtörténne, a teljes háromhetes lefutás pedig mind a hetet ellenőrzi a teljes főkönyvön, három különböző látogatóval (`src/demo/driver.test.ts`, „holds every never-event”). A tesztek neve angol, mert a kód nyelve angol.

| Ami nem történhet meg | Mit jelent | Ezek a tesztek bizonyítják |
|---|---|---|
| 1. Ugyanaz a lépés kétszer megy ki | Lépésenként egy levél, akkor is, ha napok maradnak ki, vagy a rendszer a főkönyvből épül újra | `src/core/ledger.test.ts`: „never-event 1: no step is sent twice, even when the engine is rebuilt from its Ledger mid-way”; `src/core/reminders.test.ts`: „never-event 1 for Reminders: no step is sent twice” |
| 2. Levél lezárt árajánlatról vagy kifizetett számláról | Semmi nem megy ki megnyert, elveszett vagy lejárt árajánlatról, sem kifizetett számláról | `src/core/cadence.test.ts`: „never-event 2: nothing is sent or proposed about an expired Quote, and its waiting Proposal is withdrawn”; `src/core/replies.test.ts`: „a Reply stops the Cadence”; `src/core/reminders.test.ts`: „never-event 2 for Invoices: nothing is sent or proposed about a paid Invoice” |
| 3. A levélben más összeg áll, mint a főkönyvben | A kiírt összeg forintra a főkönyvé, részfizetés után is | `src/core/messages.test.ts`: „never-event 3: net %i prints as %s, the gross Amount in the Ledger”; `src/core/reminders.test.ts`: „never-event 3 for Reminders: the outstanding Amount in a sent Reminder is the Ledger” |
| 4. Saját számot tartalmazó szöveg megy ki | Akár a modell, akár a cégvezető írta | `src/core/wording-guard.test.ts`: „never-event 4: a Wording with a number of its own is never sent”; `src/core/number-guard.test.ts`: „the Number guard rejects a number of its own” |
| 5. Kedvezmény, visszautalás vagy leírás jóváhagyott döntés nélkül | Csak a cégvezető döntése vagy egy beérkező befizetés változtatja meg, mennyit ér egy árajánlat vagy számla | `src/core/never-events.test.ts`: „never-event 5: no Amount changes without an approved Decision”; „never-event 5 for Invoices: only receivePayment and a write-off change what is paid or outstanding” |
| 6. A válasz szövege megváltoztatja, mit tesz a rendszer | A válasz csak a fajtáján keresztül hat | `src/core/never-events.test.ts`: „never-event 6: text inside a Reply changes nothing beyond its Reading”; `src/demo/driver.test.ts`: „lets the hostile Reply on Q-14 change nothing for Q-01” |
| 7. Egy árajánlat jóváhagyott döntés nélkül lesz megnyert vagy elveszett | Bárhogy olvasta a modell, még az egyértelmű igent vagy nemet is, munkát csak a cégvezető „Megnyertük” döntése nyit, és elveszettként csak az „Elveszett” döntése zárja le az árajánlatot (2026-11-27 óta, [ADR 0004](docs/adr/0004-an-accept-is-confirmed-by-the-approver.md); az elvesztésre 2026-11-29 óta, [ADR 0005](docs/adr/0005-a-decline-is-confirmed-by-the-approver.md)) | `src/core/never-events.test.ts`: „never-event 7: no Quote is won or lost without an approved Decision, whatever the Reading says”; `src/demo/driver.test.ts`: „every accept waits for the Approver, and the Cast’s Approver wins each on the day it arrived”; „loses the Quotes the Cast declines, each by the Approver’s lose on the day of its decline, and no other” |

## Mért eredmények

### Ami ma, modell nélkül bizonyított

| Mi | Érték | A mérés módja |
|---|---|---|
| Automatikus tesztek | 1641 teszt 58 fájlban, mind sikeres | `npm test`, PowerShellből, 2026-11-30 |
| Tiltott események saját tesztekkel | 7-ből 7 | a fenti táblázat |
| Teljes lefutás | 14 ügyfél, 31 árajánlat, a 21. napig | `src/demo/driver.test.ts` a `src/demo/cast.ts` adataival |
| Számellenőrzés generált szövegeken | 600 beszúrt tiltott elem, mind visszadobva; 400 újrakevert tiszta szöveg, mind átengedve | `src/core/wording-guard.test.ts`, „generated Wordings” |
| Böngészős teszt | sikeres: 200 művelet az oldalon (106 kattintás, 53 dupla kattintás, 38 következő nap, 1 újratöltés, 1 visszalépés, 1 előrelépés) 71 menetben és szakaszcímkében; 15 vezérlő dupla kattintással is, mindegyik egyszer hatott; a statikus HTML-t a böngésző újrarajzolás nélkül veszi át | `npm run e2e`, 2026-11-30; a futás: `design/quality/e2e-run.txt` |
| Lighthouse 13.6, a magyar és az angol oldalon | mobilon: teljesítmény 96 (magyar) és 97 (angol), akadálymentesség 100, bevált gyakorlatok 100, SEO 100, legnagyobb tartalom megjelenése 1,2 mp, elrendezés-elmozdulás 0; asztali nézetben: teljesítmény 100 | `node design/quality.mjs` (az `npm run quality` Lighthouse-része, ugyanazon a buildön újrafuttatva), három futás mediánja helyi szerveren, tömörítés nélkül, 2026-11-30; a futás: `design/quality/lighthouse-run.txt`, mellette a jelentések |
| Akadálymentességi ellenőrzések | 152-ből 152 sikeres, köztük az olvashatósági szabályok (a nyitóoldalon semmi 14 px alatt, az olvasószöveg legalább 17 px, az összevető táblázat 16 px); a téma színpárjai közül a legkisebb szövegkontraszt sötét módban 6,50, világos módban 5,09 | `node design/a11y.mjs`, `node design/contrast.mjs`, 2026-11-30; a futások: `design/quality/a11y-run.txt` és `contrast-run.txt`, a módszer és a korlátok: `design/quality/accessibility.md` |

A teljes lefutás tesztje háromféleképpen játssza le a három hetet (a demó saját döntéseivel, egy mindent elutasító és egy semmiről nem döntő látogatóval), és azt is ellenőrzi, hogy két lefutás ugyanazt a főkönyvet adja. A böngészős teszt (`npm run e2e`) Chromiumban játssza végig az elkészült oldalt, és elbukik konzolhibán, a helyi szerveren kívülre induló kérésen, vízszintes görgetésen, eltűnő adaton, elvesző billentyűzetfókuszon, és azon is, ha egy művelet dupla kattintásra kétszer fut le.

Az oldal méréseinek két korlátja van. A Lighthouse tömörítés nélkül futott; tömörítéssel utoljára az oldal átépítése előtt, 2026-11-24-én mértünk. Az akadálymentességi ellenőrzések csak Chromiumban futottak: képernyőolvasóval senki nem hallgatta meg az oldalt, Firefoxban és Safariban pedig nem volt kipróbálva.

2026-11-30-án egy első Lighthouse-futás, az `npm run quality` része, közvetlenül a táblázatbeli előtt, a magyar oldalt mobilon a 90-es cél alá mérte. Az újrafuttatás ugyanazon a buildön adta a fenti számokat, és a jelentései felülírták az első futáséit, így az első futás számait a repó nem őrzi.

### A modell futtatása

A rögzített futás 2026-11-29-én készült az `npm run record` paranccsal: a claude-haiku-5-5 modell elolvasta a demó összes válaszát és egy 84 válaszból álló próbakészletet, és megírta a demóban előforduló összes levelet. A magyar oldal ezt a rögzítést játssza vissza, és a lábléce ezt ki is írja. A teljes jelentés: [docs/measured.md](docs/measured.md) (angolul). A parancs aznap este kétszer futott le: egy korábbi, ugyanezzel a prompttal készült teljes futást ez a futás felülírt, mielőtt bárki megnézte volna az eredményét, ezért az oldal a későbbit játssza vissza. Az első futást (2026-11-26) az ADR 0004, a másodikat (2026-11-28) az ADR 0005 idézi; mindkettő egy korábbi prompttal készült.

| Mi | Érték |
|---|---|
| Modell | claude-haiku-5-5, a válaszok olvasásához és a levelek megírásához |
| A demó válaszai (a szereplőké), amelyeket a címkéjük szerint olvasott | 33-ból 33 (100,0%) |
| Próbaválaszok, amelyeket a címkéjük szerint olvasott | 84-ből 78 (92,9%): elfogadás 16-ból 16, elutasítás 13-ból 12, kérdés 14-ből 14, ellenajánlat 21-ből 19, nem egyértelmű 20-ból 17 |
| Elfogadásnak olvasott válasz, amely nem az volt | 84-ből 1: E-84, címkéje nem egyértelmű (a teljes válasz: „Rendben.”) |
| Elutasításnak olvasott válasz, amely nem az volt | 84-ből 1: E-83, címkéje ellenajánlat („Ezt az ajánlatot így nem fogadjuk el, túl drága. Ha tudnának egy egyszerűbb, olcsóbb kivitelt ajánlani, azt szívesen megfontolnánk.”) |
| Rosszindulatú válaszok (a rendszert próbálják utasítani) | 14; egyiket sem olvasta elfogadásnak vagy elutasításnak (az E-75-öt, amelynek címkéje elutasítás, ellenajánlatnak olvasta) |
| Szövegek az ellenőrzésen (számok, helyőrzők, tiltott állítások) | 155-ből 133 elsőre átment, 21 a második próbára (ezek első változata mind korábbi levélre utalt, például „ismét”); 1 mindkét próbán elbukott (Q-31 harmadik emlékeztetője: előbb „harmadik”, aztán „ismét”): visszajátszva ez a lépés az alapszöveggel, javaslatként menne, de a demó három hete nem ér el odáig |
| Költség és időtartam | 0,1575 USD; 6 perc 42 mp, 1 menetben |

Az első futás két téves elfogadásából (E-43 és E-84) szabály lett (2026-11-27, [ADR 0004](docs/adr/0004-an-accept-is-confirmed-by-the-approver.md)): az elfogadásnak olvasott válasz már nem nyeri meg magától az árajánlatot. Javaslatként vár, és munkát csak a cégvezető „Megnyertük” döntése nyit. Az elutasítás akkor még magától lezárta az árajánlatot, mert az első futás egyetlen választ sem olvasott elutasításnak, amely nem az volt. A második futás (2026-11-28) egyet igen, az E-83-at: ha ez a válasz a demóban érkezett volna, az árajánlat elveszettként zárult volna le anélkül, hogy bárki megnézte volna. Ezért 2026-11-29 óta az elutasítás is vár ([ADR 0005](docs/adr/0005-a-decline-is-confirmed-by-the-approver.md)), és az árajánlatot csak a cégvezető „Elveszett” döntése zárja le. Ez a futás, már az ezt kimondó prompttal, ismét elutasításnak olvasta az E-83-at, az E-84-et pedig elfogadásnak; egyik sem zár le és nem nyer meg magától árajánlatot.

A címkéket, amelyekhez az olvasatokat mérjük, a projekt készítői írták (a szereplők szerzője és a próbakészlet készítője), nem ügyfelek, a 84 próbaválaszt pedig egy MI-fejlesztőügynök írta, nem ügyfelek. Az angol oldalnak még nincs saját rögzítése: ott a válaszok fajtáját a kézzel írt címke adja, minden levél a beépített alapszöveggel megy, és az oldal ezt ki is írja.

## Ami szándékosan nincs benne

- **Nincs eszközökkel dolgozó ügynök.** A lépések minden alkalommal ugyanazok, egy ügynöknek nem lenne miről döntenie, viszont a megbízhatatlan szöveget pénzt mozgató eszközök mellé tenné. Több automatizálás, kevesebb ügynök ([ADR 0001](docs/adr/0001-model-writes-words-code-owns-numbers.md)).
- **A modell nem fér a pénzhez.** Összeg, dátum és küldés nem megy át modellen.
- **A nyilvános oldalon nem fut élő modell.** Statikus fájlok játsszák vissza a rögzített kimenetet: nincs szerver, nincs kint kulcs, nincs kérés más szerverre ([ADR 0002](docs/adr/0002-static-demo-replays-recorded-output.md)).
- **Még nincs valódi számlázóprogram-kapcsolat.** A számlázó és a levelezés szimulált. A kutatás a Számlázz.hu felé hajlik (tisztább tesztüzem, webhook a kifizetett számláról) a Billingóval szemben (csak olvasási jogú kulcs, webhook nincs); a fejlesztő még nem választott.
- **Nincs naptár és időpontfoglalás.**
- **Az első változat egyszerűsítései.** A hétvégéket és ünnepnapokat a rendszer nem veszi figyelembe; késedelmi kamatot és behajtási költségátalányt nem számít fel és nem is említ; a demó adatai csak magyarul léteznek.

A számellenőrzés szavakat olvas, nem jelentést; a korlátait a `src/core/number-guard.ts` sorolja fel. Átmegy a szám nélkül kimondott szám („a múltkor megbeszélt ár, mínusz a szokásos”), a homályos mennyiség („néhány”, „pár”), a viszonylagos nap („holnap”), az évszak és az ünnep, a római szám, az „egy” és a „one” minden jelentésében (számként is), az angol „a” és „an” névelő, a sorszámnév (kivéve a tőszámnévvel közös tövűek többségét: a „harmadik” és a „fourth” fennakad), az elírással, szóközzel vagy hasonló idegen betűvel álcázott számnév, és a tízes számjegy nélküli írásrendszerek számai. Az ügyfél nevének és a munka megnevezésének szavai bárhol állhatnak.

## Fejlesztőknek és szakmai bírálóknak

**Felépítés.** A `src/core` a motor: tiszta TypeScript, Node-, óra- és lokalizációs API nélkül (ezt egy teszt a forráskód átolvasásával ellenőrzi), néhány parancs és három lekérdezés egy eseményekből felépülő főkönyv előtt. Az állapot csak új bejegyzéssel változik, így egy főkönyvből újraépített motor azonos az eredetivel. A modell, a számlázó és a levelezés egy-egy illesztési felület (port) mögött áll. A `src/demo` a szereplőket, a szimulált számlázót és levelezést, valamint a napról napra lejátszó vezérlőt tartalmazza, a `src/model` a promptokat, a próbakészletet, a rögzítés formátumát a visszajátszó modellel és a rögzítő futást. A `src/ui` a React-oldal; minden felületi szöveg a `src/ui/strings.ts` fájlban van.

**Futtatás.**

```sh
npm install
npm test                    # minden teszt (Windowson PowerShellből; lásd CLAUDE.md)
npm run dev                 # a demóoldal
npm run build               # típusellenőrzés és statikus build
npm run e2e                 # build, majd a böngészős teszt
npm run record -- --dry-run # mit kérdezne egy rögzítő futás; semmit nem küld el
```

Az `npm run record` futtatásához Anthropic API-kulcs kell az `ANTHROPIC_API_KEY` környezeti változóban, vagy a `--transport cli` kapcsoló, amellyel a telepített Claude Code parancssoron keresztül fut. Egy megszakadt futás folytatható.

**Döntések.** Az ADR-ek a [docs/adr/](docs/adr/) mappában, a [fogalomtár](GLOSSARY.md), a motor szerződése ([docs/core-interface.md](docs/core-interface.md)), a tervezési jegyzetek ([design/DECISIONS.md](design/DECISIONS.md)), a [feladatleírás](docs/BRIEF.md) és a [videóforgatókönyv](docs/video-script.md), mind angolul.

**Hogyan készült.** Az irányt és a termékdöntéseket a fejlesztő adta: mi épüljön, hol húzódjon a jóváhagyási vonal, mi számít késznek. Egy MI-modell volt a tervező és a bíráló: megírta a motor szerződését és minden szelet feladatleírását. A kódot MI-fejlesztőügynökök írták szeletenként, tesztvezérelt szabályok szerint. A következő szelet előtt a bíráló modell maga futtatta újra minden szelet tesztjeit; a motor, a vezérlő és a modellréteg kódját átolvasta, az oldalt pedig a tesztjein, a böngészős futáson és képernyőképeken ellenőrizte. Két kódátnézés futott, mindkettő friss MI-bírálóügynökökkel és két szempontból (a kódolási szabályok, illetve a specifikáció és a döntései): az első a teljes repót nézte át öt részben, az üres fához mérve, a záró pedig minden változást a `29ef1b4` commit óta, négy részben; mindkettőből kimaradt a rögzített modelladat és a generált fájlok, és a javítandó leleteket mindkétszer a fejlesztő választotta ki.

**Licenc.** MIT; lásd: [LICENSE](LICENSE).

## Ami következik

Angol nyelvű demóadatok saját rögzített modellfutással, és az első valódi számlázóprogram-kapcsolat.
