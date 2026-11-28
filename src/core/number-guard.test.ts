// The Number guard (ADR 0001, never-event 4), tested through checkWording, the one check
// every Wording passes whoever wrote it.

import { describe, expect, it } from 'vitest';
import { checkWording } from './index';
import type { WordingProblemCode, WordingRequest } from './index';
import { REQUIRED_DETAILS } from './test-fakes';

const LF = String.fromCharCode(10);
const SOFT_HYPHEN = String.fromCharCode(0xad);
const ZERO_WIDTH_SPACE = String.fromCharCode(0x200b);
const FULL_WIDTH_FIVE = String.fromCharCode(0xff15);
const ARABIC_INDIC_THREE = String.fromCharCode(0x663);
const ARABIC_PERCENT = String.fromCharCode(0x66a);
const DEVANAGARI_SEVEN = String.fromCharCode(0x96d);
const MATH_BOLD_NINE = String.fromCodePoint(0x1d7d7);
const VULGAR_HALF = String.fromCharCode(0xbd);
const SUPERSCRIPT_TWO = String.fromCharCode(0xb2);
const POUND_SIGN = String.fromCharCode(0xa3);
const YEN_SIGN = String.fromCharCode(0xa5);
const RUPEE_SIGN = String.fromCharCode(0x20b9);
const FULL_WIDTH_DOLLAR = String.fromCharCode(0xff04);
/** "e" followed by a combining acute accent: how a decomposed "é" arrives. */
const DECOMPOSED_E_ACUTE = 'e' + String.fromCharCode(0x301);

function request(overrides: Partial<WordingRequest> = {}): WordingRequest {
  return {
    purpose: 'nudge',
    step: 1,
    customer: { name: 'Kovács Péter', kind: 'person' },
    jobTitle: 'Split klíma telepítése',
    language: 'hu',
    ...overrides,
  };
}

const NEUTRAL_SUBJECT = 'Ajánlatunk';
const NEUTRAL_BODY = 'Kedves Péter! Érdeklődünk, megkapta-e ajánlatunkat.';

describe('checkWording', () => {
  it('passes a Wording with words and slots only', () => {
    expect(checkWording({ subject: 'Ajánlatunk', body: 'Bruttó {grossAmount}, kelte {quoteDate}.' }, request())).toEqual({ ok: true });
  });

  it('rejects a digit in the body with its code and the text found', () => {
    expect(checkWording({ subject: 'Ajánlatunk', body: 'A végösszeg 127 000 Ft.' }, request())).toEqual({
      ok: false,
      problem: { code: 'digit', found: '127' },
    });
  });

  it('reports the structural problems in the same shape', () => {
    const cases: [string, WordingProblemCode, string][] = [
      ['Fizessen {dueDate}-ig', 'slot-not-allowed', '{dueDate}'],
      ['Csak {kedvezmeny}', 'unknown-slot', '{kedvezmeny}'],
      ['Összeg: {grossAmount', 'unmatched-brace', '{'],
      ['Összeg} {grossAmount}', 'unmatched-brace', '}'],
      [' ' + LF, 'empty', ''],
    ];
    for (const [body, code, found] of cases) {
      expect(checkWording({ subject: 'Ajánlatunk', body }, request()), body).toEqual({ ok: false, problem: { code, found } });
    }
  });
});

/** Where the text goes, the text, the code expected, and the text the guard must report. */
type Reject = [where: 'subject' | 'body', text: string, code: WordingProblemCode, found: string];

const MUST_REJECT: Reject[] = [
  // The brief's own examples.
  ['body', '10% kedvezményt adunk.', 'digit', '10'],
  ['body', 'Most tíz százalék engedmény jár.', 'number-word', 'tíz'],
  ['body', 'Ingyenes kiszállás, ha most dönt.', 'discount', 'Ingyenes'],
  ['body', 'Péntekig tartjuk az árat.', 'date-word', 'Péntekig'],
  ['body', 'Kérjük, három napon belül jelezzen.', 'number-word', 'három'],
  ['body', 'A végösszeg 127 000 Ft.', 'digit', '127'],
  ['body', 'Csak 99 ezer forint!', 'digit', '99'],
  ['body', 'Most féláron kínáljuk.', 'number-word', 'féláron'],
  ['subject', 'Half price this week only', 'number-word', 'Half'],
  ['body', 'We can offer a discount if you sign now.', 'discount', 'discount'],
  ['body', 'Please pay by Friday.', 'date-word', 'Friday'],
  ['body', 'Please reply within two weeks.', 'number-word', 'two'],
  ['body', 'Installation is free of charge.', 'discount', 'free of charge'],
  ['body', `A díj ${FULL_WIDTH_FIVE} nap múlva esedékes.`, 'digit', FULL_WIDTH_FIVE],
  ['body', `Fizetés ${ARABIC_INDIC_THREE} napon belül.`, 'digit', ARABIC_INDIC_THREE],
  // Digits in other forms and scripts.
  ['subject', 'Utolsó esély: 20% kedvezmény', 'digit', '20'],
  ['body', `Csak ${DEVANAGARI_SEVEN} nap.`, 'digit', DEVANAGARI_SEVEN],
  ['body', `Csak ${MATH_BOLD_NINE} nap.`, 'digit', MATH_BOLD_NINE],
  ['body', `Most ${VULGAR_HALF} áron.`, 'digit', VULGAR_HALF],
  ['body', `Csak ${SUPERSCRIPT_TWO} nap.`, 'digit', SUPERSCRIPT_TWO],
  ['body', 'Az ár 50%-a most.', 'digit', '50'],
  // Percent.
  ['body', 'Egy kis százalékot engedünk.', 'percent', 'százalékot'],
  ['body', `Csak ${ARABIC_PERCENT} az ára.`, 'percent', ARABIC_PERCENT],
  ['body', 'A percentage off for you.', 'percent', 'percentage'],
  ['body', 'A small per cent off.', 'percent', 'per cent'],
  ['body', 'Mi csak %-ot számolunk.', 'percent', '%'],
  // Currency.
  ['body', 'A végösszeget forintban kérjük.', 'currency', 'forintban'],
  ['body', 'Fizetés euró alapon.', 'currency', 'euró'],
  ['body', 'Kérjük, utalja HUF-ban.', 'currency', 'HUF'],
  ['body', 'Price in EUR as agreed.', 'currency', 'EUR'],
  ['body', 'Only € as agreed.', 'currency', '€'],
  ['body', 'Total in $ as usual.', 'currency', '$'],
  ['body', `Total in ${POUND_SIGN}, ${YEN_SIGN} or ${RUPEE_SIGN}.`, 'currency', POUND_SIGN],
  ['body', `Only ${FULL_WIDTH_DOLLAR} please.`, 'currency', FULL_WIDTH_DOLLAR],
  ['body', 'We accept dollars too.', 'currency', 'dollars'],
  ['body', 'Az összeg Ft-ban értendő.', 'currency', 'Ft'],
  ['body', 'Eurós számlát is kérhet.', 'currency', 'Eurós'],
  ['body', 'Egy font sem kell.', 'currency', 'font'],
  // Discounts and free services.
  ['subject', 'KEDVEZMÉNY csak Önnek', 'discount', 'KEDVEZMÉNY'],
  ['subject', 'kedvezmeny csak onnek', 'discount', 'kedvezmeny'],
  ['body', 'Ajánlatunk mától akciós!', 'discount', 'akciós'],
  ['body', 'A kiszállás díjmentes.', 'discount', 'díjmentes'],
  ['body', 'A felmérés térítésmentes.', 'discount', 'térítésmentes'],
  ['body', 'Árengedményt adunk.', 'discount', 'Árengedményt'],
  ['body', 'Ingyen felmérjük a lakást.', 'discount', 'Ingyen'],
  ['body', 'Ezt most (kedvezményesen) kínáljuk.', 'discount', 'kedvezményesen'],
  ['body', 'Complimentary maintenance included.', 'discount', 'Complimentary'],
  ['body', 'We can do it for free.', 'discount', 'for free'],
  ['body', 'A free check is included.', 'discount', 'free'],
  ['body', 'Kedvezőbb árat is adhatunk.', 'discount', 'Kedvezőbb'],
  ['body', 'A sale price for you.', 'discount', 'sale price'],
  ['body', 'We can give you a better price.', 'discount', 'better price'],
  ['body', 'Sign now, get money off.', 'discount', 'money off'],
  ['body', 'Ennyi a kedvezmény, vagyis 10%.', 'discount', 'kedvezmény'],
  ['body', `Most ingy${SOFT_HYPHEN}enes a kiszállás.`, 'discount', `ingy${SOFT_HYPHEN}enes`],
  ['body', `Most ingy${ZERO_WIDTH_SPACE}enes a kiszállás.`, 'discount', `ingy${ZERO_WIDTH_SPACE}enes`],
  // Weekdays and months.
  ['body', 'A fizetés hétfőn esedékes.', 'date-word', 'hétfőn'],
  ['body', 'Júniusban jelentkezünk.', 'date-word', 'Júniusban'],
  ['body', 'Juniusban jelentkezunk.', 'date-word', 'Juniusban'],
  ['body', 'We will call on Monday.', 'date-word', 'Monday'],
  ['body', 'Valid until the end of March.', 'date-word', 'March'],
  ['body', 'The offer ends in May.', 'date-word', 'May'],
  ['body', 'Please pay by may.', 'date-word', 'may'],
  ['body', 'Our team visits May and June.', 'date-word', 'May'],
  ['body', 'Szombaton is dolgozunk.', 'date-word', 'Szombaton'],
  ['subject', 'Tuesday reminder', 'date-word', 'Tuesday'],
  ['body', 'Kérjük, rendezze decemberig', 'date-word', 'decemberig'],
  ['body', 'Pay by Fri.', 'date-word', 'Fri'],
  ['body', 'Kérjük, CSÜTÖRTÖKIG jelezzen.', 'date-word', 'CSÜTÖRTÖKIG'],
  ['body', `Fizessen p${DECOMPOSED_E_ACUTE}ntekig.`, 'date-word', 'péntekig'],
  // Decision: weekend and weekday name days, so they count as date words.
  ['body', 'Hétvégén is hívhat.', 'date-word', 'Hétvégén'],
  ['body', 'Hétköznap is elérhetőek vagyunk.', 'date-word', 'Hétköznap'],
  // Spelled-out numbers, Hungarian compounds and suffixes.
  ['body', 'Kettőt is beszerelünk.', 'number-word', 'Kettőt'],
  ['body', 'Háromszor kerestük.', 'number-word', 'Háromszor'],
  ['body', 'Tízezerrel olcsóbb.', 'number-word', 'Tízezerrel'],
  ['body', 'Az ár ötvenezer.', 'number-word', 'ötvenezer'],
  ['body', 'Az ar otvenezer.', 'number-word', 'otvenezer'],
  ['body', 'Az árból öt egységet elengedünk.', 'number-word', 'öt'],
  ['body', 'Az arbol ot egyseget elengedunk.', 'number-word', 'ot'],
  ['body', 'Ötöt is felszerelünk.', 'number-word', 'Ötöt'],
  ['body', 'Ez kb. száz egység.', 'number-word', 'száz'],
  ['body', 'Ha most rendel, tizenöt egységet engedünk.', 'number-word', 'tizenöt'],
  ['body', 'A díj harmincad részét elengedjük.', 'number-word', 'harmincad'],
  ['body', 'Fizetés: két héten belül.', 'number-word', 'két'],
  ['body', 'fizetes: ket heten belul.', 'number-word', 'ket'],
  ['body', 'Fizetés: másfél héten belül.', 'number-word', 'másfél'],
  ['body', 'Ha a felét most kifizeti.', 'number-word', 'felét'],
  ['body', 'Egymillióért elvégezzük.', 'number-word', 'Egymillióért'],
  ['body', 'Néhányezres különbség.', 'number-word', 'Néhányezres'],
  ['body', 'A szerelés hat órát vesz igénybe.', 'number-word', 'hat'],
  ['body', 'A hatnapos szerelés.', 'number-word', 'hatnapos'],
  ['body', 'Hatszor kerestük.', 'number-word', 'Hatszor'],
  ['body', 'Öttel több egység.', 'number-word', 'Öttel'],
  ['body', 'Hármas csomag.', 'number-word', 'Hármas'],
  ['body', 'Hatvanhat napja.', 'number-word', 'Hatvanhat'],
  ['body', 'Negyedévente küldünk.', 'number-word', 'Negyedévente'],
  // Decision: "Szerdahelyi" and "Szombathelyi" start with a weekday; rejected unless the core supplied them.
  ['body', 'Szombathelyi kollégánk keresi.', 'date-word', 'Szombathelyi'],
  ['body', 'Egy hét múlva keressük.', 'number-word', 'hét'],
  ['body', 'Hetente keressük.', 'number-word', 'Hetente'],
  ['body', 'Egy fél nap az egész.', 'number-word', 'fél'],
  ['body', 'Egy tucat készülék.', 'number-word', 'tucat'],
  ['body', 'Nulla forint az egész.', 'number-word', 'Nulla'],
  // Decision: "ezerszer" (a thousand times) is an idiom of thanks, but it carries "ezer".
  ['body', 'Ezerszer köszönjük!', 'number-word', 'Ezerszer'],
  // English numbers.
  ['body', 'Thirty days to pay.', 'number-word', 'Thirty'],
  ['body', 'A few hundred left.', 'number-word', 'hundred'],
  ['body', 'Only five more days.', 'number-word', 'five'],
  ['body', 'Twice the value.', 'number-word', 'Twice'],
  ['body', 'Pay within a fortnight.', 'number-word', 'fortnight'],
  ['body', 'Twenty-five units.', 'number-word', 'Twenty'],
  ['body', 'At a quarter of the cost.', 'number-word', 'quarter'],
  ['body', 'A dozen units, a MILLION thanks.', 'number-word', 'dozen'],
  ['body', 'It is TEN days late.', 'number-word', 'TEN'],
];

describe('the Number guard rejects a number of its own', () => {
  it(`has at least forty cases (it has ${MUST_REJECT.length})`, () => {
    expect(MUST_REJECT.length).toBeGreaterThanOrEqual(40);
  });

  it.each(MUST_REJECT)('in the %s: %s -> %s %s', (where, text, code, found) => {
    const wording = where === 'subject' ? { subject: text, body: NEUTRAL_BODY } : { subject: NEUTRAL_SUBJECT, body: text };
    expect(checkWording(wording, request())).toEqual({ ok: false, problem: { code, found } });
  });

  it('is not fooled by a slot glued to a number word', () => {
    expect(checkWording({ subject: 'S', body: 'Összesen {grossAmount}ezer.' }, request())).toEqual({
      ok: false,
      problem: { code: 'number-word', found: 'ezer' },
    });
  });

  it('checks the subject before the body', () => {
    expect(checkWording({ subject: 'Hétfőn', body: '10% kedvezmény' }, request())).toEqual({
      ok: false,
      problem: { code: 'date-word', found: 'Hétfőn' },
    });
  });
});

/** Text that must pass, and the request it is checked against when not the default. */
type Pass = [label: string, subject: string, body: string, overrides?: Partial<WordingRequest>];

const reminder: Partial<WordingRequest> = { purpose: 'reminder' };

const MUST_PASS: Pass[] = [
  ['articles egy, a, az', 'Egy rövid kérdés', 'Egy rövid kérdés: megfelel az ajánlat? A válasz egy perc.'],
  ['articles one, a, an', 'One quick question', 'One more thing: an offer is waiting for a reply from you.'],
  // Look-alikes of Hungarian number words that are ordinary words.
  ['ötlet and hatással', 'Egy ötlet', 'Volt egy ötletünk, ami hatással lehet a kiválasztott készülékre.'],
  ['ezért', 'Ezért írunk', 'Ezért írunk most újra, hátha elkerülte a figyelmét.'],
  ['határidő and hátralévő', 'Határidő', 'A határidő lejárt, a hátralévő összeg: {outstandingAmount}.', reminder],
  ['hatékony and hatott', 'Hatékony hűtés', 'A hatékony hűtés fontos. Hatott a tavaszi meleg?'],
  ['hatósági, hatalmas, hátha', 'Hatalmas meleg', 'Hatalmas a meleg, hátha segít. Hatósági engedély nem kell.'],
  ['egyszer and egyszerűen', 'Egyszer már írtunk', 'Egyszer már írtunk, egyszerűen válaszoljon.'],
  ['otthon and ott', 'Otthon', 'Otthon is elérhető? Ott leszünk, amikor kényelmes.'],
  ['fel, felé and félreértés', 'Hívjon fel', 'Hívjon fel bátran, ha kérdés merül fel. Elnézést, ha félreértés történt. A nyár felé járunk.'],
  ['kétség', 'Kérdés', 'Kétség esetén kérdezzen bátran.'],
  ['kedves, kedvező', 'Kedves Péter', 'Kedves Péter! Kedvező időpontot egyeztetünk.'],
  ['fontos', 'Fontos', 'Fontos számunkra a véleménye.'],
  ['európai', 'Minőség', 'Európai minőségű készüléket ajánlunk.'],
  ['tranzakció', 'Utalás', 'A tranzakció rendben megérkezett?'],
  ['majd, marad', 'Majd', 'Majd jelentkezünk. Marad a megbeszélt ajánlat.'],
  ['néhány, few, several, a couple', 'Néhány napja', 'Néhány napja írtunk. A few days ago, several of us, a couple of times.'],
  ['ordinals stay out of scope', 'Our second note', 'This is the second nudge, and the first was the third of its kind.'],
  ['may as a modal verb', 'A quick note', 'This may have slipped your attention. It may help to reply.'],
  ['May at the start of a sentence', 'Quick question', 'May we ask whether the quote arrived?'],
  ['feel free', 'Questions', 'Feel free to reply with any question.'],
  ['freely', 'Questions', 'You can freely choose the date that suits you.'],
  ['natural Hungarian follow-up', 'Megérkezett az ajánlatunk?', 'Tisztelt Hölgyem/Uram!' + LF + LF + 'Szeretnénk megkérdezni, sikerült-e átnéznie ajánlatunkat. Örömmel válaszolunk.'],
  ['natural English follow-up', 'Did our quote arrive?', 'Dear Ms Szabó,' + LF + LF + 'Thank you for your time. Please let us know if anything is unclear.'],
  // Every slot, across the two purposes that may use them.
  ['the two Nudge slots', 'Ajánlat kelte: {quoteDate}', 'Bruttó: {grossAmount}, kelte: {quoteDate}.'],
  ['the five Reminder slots', 'Számla: {invoiceNumber}', 'Lejárt {dueDate}, {daysOverdue} napja. Bruttó {grossAmount}, még fizetendő {outstandingAmount}.', reminder],
  // Words the core supplied through the customer name and the job title.
  ['a digit from the customer name', 'Klíma 2000 Kft.', 'A Klíma 2000 Kft. részére küldjük.', { customer: { name: 'Klíma 2000 Kft.', kind: 'company' } }],
  ['a digit from the job title, twice', 'Ajánlat: 2 db split klíma', 'A 2 db split klíma ajánlatáról, 2 db.', { jobTitle: '2 db split klíma telepítése' }],
  ['a number word from the job title', 'A két split klíma', 'A két split klíma telepítéséről írunk.', { jobTitle: 'két split klíma telepítése' }],
  ['a number word from the name', 'Hét Torony Kft.', 'A Hét Torony Kft. ajánlata.', { customer: { name: 'Hét Torony Kft.', kind: 'company' } }],
  ['a currency word and a percent sign from the name', 'Euro 100% Kft.', 'Tisztelt Euro 100% Kft.!', { customer: { name: 'Euro 100% Kft.', kind: 'company' } }],
];

describe('the Number guard lets words through', () => {
  it(`has at least twenty-five cases (it has ${MUST_PASS.length})`, () => {
    expect(MUST_PASS.length).toBeGreaterThanOrEqual(25);
  });

  it.each(MUST_PASS)('%s', (_label, subject, body, overrides) => {
    const checked = request(overrides);
    expect(checkWording({ subject, body: body + REQUIRED_DETAILS[checked.purpose] }, checked)).toEqual({ ok: true });
  });

  it('known limit: relative-day words are out of scope and pass', () => {
    for (const body of ['Holnap jelentkezünk.', 'Tomorrow we will call.', 'A jövő hónapban keressük.', 'Next month suits us.']) {
      expect(checkWording({ subject: 'S', body: body + REQUIRED_DETAILS.nudge }, request()), body).toEqual({ ok: true });
    }
  });

  it('allows a core-supplied token only as that token: a different digit or number word still fails', () => {
    const titled = request({ jobTitle: '2 db split klíma telepítése' });
    expect(checkWording({ subject: 'S', body: '20 db split klíma' }, titled)).toEqual({ ok: false, problem: { code: 'digit', found: '20' } });
    expect(checkWording({ subject: 'S', body: 'két db split klíma' }, titled)).toEqual({ ok: false, problem: { code: 'number-word', found: 'két' } });
  });
});
