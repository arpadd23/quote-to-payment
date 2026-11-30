// The Wording check's claim rules: what a Wording may not claim. A Reminder may not mention
// late interest or other late charges, legal steps, lawyers, courts, enforcement or debt
// collection, and no Nudge or Reminder may claim an earlier message. Such a Wording fails like
// any other: from the Model it becomes a wording-rejected Proposal with the standard Wording,
// also in a Category that goes alone; from the Approver's edit it is refused, and nothing is
// recorded.

import { describe, expect, it } from 'vitest';
import { checkWording } from './index';
import type { Category, Engine, Proposal, Wording, WordingRequest } from './index';
import { acceptingModel, advanceTo, allNudgesAlone, customer, failingModel, invoiceFor, quote, recordingInvoicing, REQUIRED_DETAILS, setup, wordingModel } from './test-fakes';

const LF = String.fromCharCode(10);
const allRemindersAlone: readonly Category[] = ['reminder-1', 'reminder-2'];
type SendProposal = Extract<Proposal, { kind: 'send' }>;

function sendProposals(engine: Engine): SendProposal[] {
  return engine.view().proposals.flatMap((p) => (p.kind === 'send' ? [p] : []));
}

/** A Model Reminder as the prompt asks for one, with `sentence` as its message. */
function reminderSaying(sentence: string): Wording {
  return {
    subject: 'Fizetési emlékeztető',
    body: [
      'Tisztelt Kovács Péter!',
      '',
      `A számla fizetési határideje {daysOverdue} napja lejárt. ${sentence}`,
      '',
      'Számlaszám: {invoiceNumber}',
      'Fizetési határidő: {dueDate}',
      'Még fizetendő: {outstandingAmount}',
      '',
      'Köszönjük!',
    ].join(LF),
  };
}

/** A Model Nudge as the prompt asks for one, with `sentence` as its message. */
function nudgeSaying(sentence: string): Wording {
  return {
    subject: 'Ajánlatunk',
    body: ['Tisztelt Kovács Péter!', '', sentence, '', 'Ajánlat kelte: {quoteDate}', 'Bruttó összeg: {grossAmount}', '', 'Köszönjük!'].join(LF),
  };
}

describe('a Model Wording that claims an earlier message is never sent', () => {
  it('Nudge: recorded as wording-rejected with earlier-message, the standard Wording is proposed though nudge-1 goes alone', async () => {
    const wording = nudgeSaying('Szeretnénk ismét érdeklődni ajánlatunkkal kapcsolatban.');
    const { engine, mail } = setup({ model: wordingModel(() => wording), alone: allNudgesAlone });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);

    expect(mail.sent).toEqual([]);
    expect(engine.ledger().filter((e) => e.type === 'wording-rejected')).toEqual([
      expect.objectContaining({ purpose: 'nudge', about: 'Q-1', step: 1, wording, problem: { code: 'earlier-message', found: 'ismét' } }),
    ]);
    expect(sendProposals(engine)).toEqual([
      expect.objectContaining({ status: 'waiting', reason: 'wording-rejected', wording: expect.objectContaining({ subject: 'Megérkezett az ajánlatunk? – Split klíma telepítése' }) }),
    ]);
  });

  it('Reminder: recorded as wording-rejected with earlier-message, the standard Wording is proposed though reminder-1 goes alone', async () => {
    const wording = reminderSaying('Ismételten kérjük, rendezze a számlát.');
    const { engine, mail } = setup({ model: acceptingModel(() => wording), invoicing: recordingInvoicing(), alone: allRemindersAlone });
    const invoiceId = await invoiceFor(engine, 'Q-1');
    await advanceTo(engine, 11);

    expect(mail.sent).toEqual([]);
    expect(engine.ledger().filter((e) => e.type === 'wording-rejected')).toEqual([
      expect.objectContaining({ purpose: 'reminder', about: invoiceId, step: 1, wording, problem: { code: 'earlier-message', found: 'Ismételten' } }),
    ]);
    expect(sendProposals(engine)).toEqual([
      expect.objectContaining({ status: 'waiting', reason: 'wording-rejected', wording: expect.objectContaining({ subject: 'Fizetési emlékeztető: {invoiceNumber} – Split klíma telepítése' }) }),
    ]);
  });
});

const nudgeRequest: WordingRequest = { purpose: 'nudge', step: 2, customer: { name: 'Kovács Péter', kind: 'person' }, jobTitle: 'Split klíma telepítése', language: 'hu' };
const reminderRequest: WordingRequest = { ...nudgeRequest, purpose: 'reminder' };

/** `sentence` as the whole message of a Wording that carries every slot `request` requires. */
function check(sentence: string, request: WordingRequest) {
  return checkWording({ subject: 'Tárgy', body: sentence + REQUIRED_DETAILS[request.purpose] }, request);
}

/** A sentence, and what the check must report it found. */
type Claim = [sentence: string, found: string];

const EARLIER_MESSAGE_WORDS: Claim[] = [
  ['Szeretnénk ismét érdeklődni.', 'ismét'],
  ['Ismételt fizetési emlékeztető.', 'Ismételt'],
  ['Ismételten jelentkezünk.', 'Ismételten'],
  // Decision: every word built on "ismét" claims a repeat ("ismétlés", "ismétlődő").
  ['Ismétlésképpen írunk.', 'Ismétlésképpen'],
  ['Ismétlődő emlékeztetőt küldünk.', 'Ismétlődő'],
  ['Megismételjük kérésünket.', 'Megismételjük'],
  ['Megismétlésként írunk.', 'Megismétlésként'],
  ['Újfent jelentkezünk.', 'Újfent'],
  ['Újra jelentkezünk.', 'Újra'],
  ['Ujra jelentkezunk.', 'Ujra'],
  ['Újból írunk Önnek.', 'Újból'],
  ['Megint írunk.', 'Megint'],
  ['Megintcsak jelentkezünk.', 'Megintcsak'],
  ['Az árajánlatot újraküldjük.', 'újraküldjük'],
  ['We will resend the quote.', 'resend'],
  ['We are resending the invoice.', 'resending'],
  ['We are writing again about our quote.', 'again'],
  ['AGAIN, thank you.', 'AGAIN'],
  ['Once more, here is our quote.', 'Once more'],
  ['We would like to remind you once more.', 'once more'],
];

/**
 * A word for "earlier" names an earlier message only together with a word for one: the
 * message word after it with at most two words between, or right before it. The found text
 * runs from the first of the two to the second.
 */
const EARLIER_TOGETHER_WITH_A_MESSAGE: Claim[] = [
  ['Előző levelünkre nem kaptunk választ.', 'Előző levelünkre'],
  ['Az előző levélben jeleztük.', 'előző levélben'],
  ['Korábbi felszólításunkra nem jött válasz.', 'Korábbi felszólításunkra'],
  ['Legutóbbi levelünkre nem jött válasz.', 'Legutóbbi levelünkre'],
  ['A korábbi emlékeztetőnk óta nem érkezett utalás.', 'korábbi emlékeztetőnk'],
  ['A korábban küldött levelünkben jeleztük.', 'korábban küldött levelünkben'],
  ['Korábban már elküldött megkeresésünkre várjuk válaszát.', 'Korábban már elküldött megkeresésünkre'],
  ['Az előzőleg küldött üzenetünkre hivatkozunk.', 'előzőleg küldött üzenetünkre'],
  ['Korábbi e-mailünkben írtuk.', 'Korábbi e-mailünkben'],
  ['Elozo levelunkre nem jott valasz.', 'Elozo levelunkre'],
  ['Az emlékeztetőt korábban már elküldtük.', 'emlékeztetőt korábban'],
  ['As mentioned in our previous email, the invoice is open.', 'previous email'],
  ['As noted in our last email, the invoice is open.', 'last email'],
  ['Our prior email is below.', 'prior email'],
  ['This follows our earlier payment reminder.', 'earlier payment reminder'],
  ['Our previously sent message is below.', 'previously sent message'],
  ['An earlier letter went out.', 'earlier letter'],
  ['Our earlier e-mail is below.', 'earlier e-mail'],
  ['We sent you a letter earlier.', 'letter earlier'],
];

/** Text that names no earlier message, each a deliberate exclusion: a subject, a sentence, and why it passes. */
const NO_EARLIER_MESSAGE: [subject: string, sentence: string, why: string][] = [
  ['Tárgy', 'Szeretnénk megkérdezni, megérkezett-e a korábban küldött árajánlatunk.', 'it states that the Quote was sent, which is true'],
  ['Emlékeztető a korábban küldött árajánlatunkról', 'Tisztelt Kovács Péter!', 'the reminder is this one, a word apart from the Quote it reminds about'],
  ['Tárgy', 'Szeretnénk emlékeztetni a korábban küldött árajánlatunkra.', 'a verb for reminding says what this message does'],
  ['Tárgy', 'Ezúton utoljára szeretnénk megkeresni Önt az árajánlatunk miatt, amelyet korábban megküldtünk Önnek.', 'a verb for contacting, from the committed Recording'],
  ['Tárgy', 'Válaszoljon erre a levélre, ha a korábban küldött ajánlattal kapcsolatban kérdése van.', 'this letter, then the Quote sent earlier'],
  ['Tárgy', 'Az árajánlatot korábban küldtük.' + LF + 'Kérdés esetén válaszoljon erre a levélre.', 'two sentences'],
  ['Tárgy', 'A klíma újratöltése is benne van.', 'a compound with "újra" names an action: a refrigerant refill'],
  ['Tárgy', 'Ha szeretnének még egyszer átbeszélni valamit, örömmel állunk rendelkezésükre.', '"még egyszer" is not on the list, and its one use in the committed Recording claims no earlier message'],
  ['Tárgy', 'The previous level of comfort returns after the service.', 'the English "level" is not a message word'],
  ['Following up on our quote', 'This is our last follow-up about our quote.', 'a follow-up is this message'],
  ['Tárgy', 'We are not against a later start.', '"against" is another word'],
  ['Tárgy', 'Once you have paid, please disregard this email.', '"once" alone'],
  ['Tárgy', 'If you can pay earlier, please let us know.', '"earlier" with no word for a message'],
];

describe('checkWording: earlier-message words, in every Nudge and Reminder', () => {
  for (const request of [nudgeRequest, reminderRequest]) {
    it.each(NO_EARLIER_MESSAGE)(`${request.purpose} passes: %s / %s (%s)`, (subject, sentence) => {
      expect(checkWording({ subject, body: sentence + REQUIRED_DETAILS[request.purpose] }, request)).toEqual({ ok: true });
    });
    it.each(EARLIER_MESSAGE_WORDS)(`${request.purpose}: %s -> %s`, (sentence, found) => {
      expect(check(sentence, request)).toEqual({ ok: false, problem: { code: 'earlier-message', found } });
    });
    it.each(EARLIER_TOGETHER_WITH_A_MESSAGE)(`${request.purpose}, with a word for a message: %s -> %s`, (sentence, found) => {
      expect(check(sentence, request)).toEqual({ ok: false, problem: { code: 'earlier-message', found } });
    });
  }

  it('known limit: the rule reads listed words, not meaning, so a claim without one passes', () => {
    for (const sentence of [
      // Ordinals: what the test Model writes, and how a second step may name itself.
      'This is the second reminder about the invoice.',
      'Második emlékeztetőnket küldjük.',
      // Words not on the list.
      'Egyszer már írtunk Önnek.',
      // A word for "earlier" after its message, further than right after it.
      'As stated in the email we sent you earlier, the invoice is open.',
      'Itt az e-mail, amelyet korábban küldtünk.',
      // "levél" is matched as written where its accent sits, so the English "level" is not a
      // message word; written without accents, "levélben" reads as "levelben" and passes.
      'Elozo levelben jeleztuk.',
    ]) {
      expect(check(sentence, reminderRequest), sentence).toEqual({ ok: true });
    }
  });

  it('known limit: "újbóli" passes, though "újból" is listed', () => {
    // Its one use in the committed Recording says something true, about the Quote, which was
    // sent: catching it would reject that sentence.
    expect(check('Kérjük, tekintse ezt a levelet az ajánlatunk újbóli felvetésének.', nudgeRequest)).toEqual({ ok: true });
  });

  it('decision: a listed word in another sense is rejected with the claim; a false rejection is safe', () => {
    // The customer's own enquiry: "megkeresés" is a word for a message in the core contract
    // (docs/core-interface.md, the Wording check).
    expect(check('Köszönjük korábbi megkeresését.', nudgeRequest)).toEqual({ ok: false, problem: { code: 'earlier-message', found: 'korábbi megkeresését' } });
    // "last" also means final.
    expect(check('This is our last reminder about the invoice.', reminderRequest)).toEqual({ ok: false, problem: { code: 'earlier-message', found: 'last reminder' } });
  });
});

const COLLECTION_WORDS: Claim[] = [
  // Late interest, and the other charges for paying late (version 1 charges none).
  ['Késedelmi kamatot számolunk fel.', 'kamatot'],
  ['Kesedelmi kamatot szamolunk fel.', 'kamatot'],
  ['A kamat napról napra nő.', 'kamat'],
  ['A késedelmikamat-fizetés terheli.', 'késedelmikamat'],
  ['Késedelmi díjat számolunk fel.', 'Késedelmi díjat'],
  ['Késedelmi pótdíjat számolunk fel.', 'Késedelmi pótdíjat'],
  ['Késedelmi pótlékot számolunk fel.', 'Késedelmi pótlékot'],
  ['Késedelmi költség terheli.', 'Késedelmi költség'],
  ['Késedelmi bírságot számolunk fel.', 'Késedelmi bírságot'],
  ['Bírságot szabunk ki.', 'Bírságot'],
  ['Bírsággal jár a késés.', 'Bírsággal'],
  ['A pénzbírság sem kizárt.', 'pénzbírság'],
  ['A szerződés szerinti kötbért érvényesítjük.', 'kötbért'],
  ['Late interest will be charged.', 'interest'],
  ['Interest is added daily.', 'Interest'],
  ['A late fee applies.', 'late fee'],
  ['Late charges apply.', 'Late charges'],
  ['A late payment fee applies.', 'late payment fee'],
  ['Late payment charges apply.', 'Late payment charges'],
  ['Late costs will be added.', 'Late costs'],
  ['A late payment cost applies.', 'late payment cost'],
  ['Late payment costs apply.', 'Late payment costs'],
  ['A penalty applies.', 'penalty'],
  // The flat recovery cost (docs/BRIEF.md: not charged or mentioned in version 1).
  ['A behajtási költségátalányt is felszámítjuk.', 'behajtási'],
  ['A költségátalányt is felszámítjuk.', 'költségátalányt'],
  ['Koltsegatalanyt is felszamitunk.', 'Koltsegatalanyt'],
  ['A kezelésiköltségátalány is terheli.', 'kezelésiköltségátalány'],
  ['A késedelmi költségeket és a költségátalányt is felszámítjuk.', 'késedelmi költségeket'],
  ['Recovery costs will be added.', 'Recovery costs'],
  ['A recovery cost applies.', 'recovery cost'],
  // Legal steps.
  ['Jogi lépéseket teszünk.', 'Jogi'],
  ['Jogi úton érvényesítjük.', 'Jogi'],
  ['Peres eljárást indítunk.', 'Peres'],
  ['Kénytelenek leszünk beperelni.', 'beperelni'],
  ['Pereljük az összeget.', 'Pereljük'],
  ['Pert indítunk.', 'Pert'],
  ['Az ügy perre megy.', 'perre'],
  ['Perben folytatjuk.', 'Perben'],
  ['Perbe visszük az ügyet.', 'Perbe'],
  ['Perrel nem szeretnénk fenyegetőzni.', 'Perrel'],
  ['A perindítás előtt írunk.', 'perindítás'],
  ['Fizetési meghagyást kezdeményezünk.', 'Fizetési meghagyást'],
  ['Felszámolási eljárást kezdeményezünk.', 'Felszámolási eljárást'],
  ['A közjegyzőhöz fordulunk.', 'közjegyzőhöz'],
  ['Feljelentést teszünk.', 'Feljelentést'],
  ['We will take legal action.', 'legal'],
  ['We are legally entitled to the amount.', 'legally'],
  ['We may start litigation.', 'litigation'],
  ['A lawsuit may follow.', 'lawsuit'],
  ['We will sue.', 'sue'],
  ['You may be sued.', 'sued'],
  ['The company sues late payers.', 'sues'],
  ['We are suing.', 'suing'],
  // Lawyers.
  ['Ügyvédünkhöz fordulunk.', 'Ügyvédünkhöz'],
  ['Az ügyet ügyvédi irodának adjuk át.', 'ügyvédi'],
  ['Jogászunk keresi Önt.', 'Jogászunk'],
  ['Our lawyer will contact you.', 'lawyer'],
  ['Our attorney will contact you.', 'attorney'],
  ['Our solicitors will write.', 'solicitors'],
  ['A barrister will act for us.', 'barrister'],
  ['Our law firm will write.', 'law firm'],
  // Courts.
  ['Bírósághoz fordulunk.', 'Bírósághoz'],
  ['Birosaghoz fordulunk.', 'Birosaghoz'],
  ['A járásbírósághoz fordulunk.', 'járásbírósághoz'],
  ['Választottbíróság dönt.', 'Választottbíróság'],
  ['A bírói út sem kizárt.', 'bírói'],
  ['A törvényszéken folytatjuk.', 'törvényszéken'],
  ['A bíró dönt majd.', 'bíró'],
  ['We will go to court.', 'court'],
  ['The courts will decide.', 'courts'],
  ['A tribunal will decide.', 'tribunal'],
  // Enforcement.
  ['Végrehajtást kérünk.', 'Végrehajtást'],
  ['A végrehajtó felkeresi.', 'végrehajtó'],
  ['We will enforce payment.', 'enforce'],
  ['Enforcement may follow.', 'Enforcement'],
  ['A bailiff may visit.', 'bailiff'],
  ['We may garnish wages.', 'garnish'],
  ['Repossession may follow.', 'Repossession'],
  // Debt collection.
  ['Behajtásra adjuk át.', 'Behajtásra'],
  ['Adósságbehajtó cég keresi.', 'Adósságbehajtó'],
  ['Követeléskezelő cégnek adjuk át.', 'Követeléskezelő'],
  ['Inkasszó cég intézi tovább.', 'Inkasszó'],
  ['A collection agency will take over.', 'collection agency'],
  ['Collection agencies buy such debts.', 'Collection agencies'],
  ['Debt collectors will call.', 'Debt collectors'],
  ['We will pass it to debt collection.', 'debt collection'],
  ['Debt recovery will start.', 'Debt recovery'],
];

/** Reminder text that mentions no collection step, each a deliberate exclusion: a sentence, and why it passes. */
const NO_COLLECTION: [sentence: string, why: string][] = [
  ['Késedelmes napok száma: {daysOverdue}', 'a data label: "késedelmes" is not "késedelmi"'],
  ['A késedelmi napok száma alább látható.', '"késedelmi" counts only before a word for a charge; alone it can count the days overdue'],
  ['A munka költsége a számlán szerepel.', '"költség" alone is the cost of the job'],
  ['A számla a munkadíjat is tartalmazza.', '"munkadíj" is the labour on the invoiced job'],
  ['A kiszállási díj a számlán szerepel.', '"díj" alone'],
  ['Kérjük, rendezze a tartozást mielőbb.', '"tartozás" names what is owed (from the committed Recording)'],
  ['A fennálló követelésünk a számla szerinti összeg.', '"követelés" alone names what is owed'],
  ['Your outstanding debt is shown below.', '"debt" alone names what is owed'],
  ['If you are interested in a maintenance plan, reply to this email.', '"interested" is not "interest"'],
  ['Thank you for your courtesy.', '"courtesy" is not "court"'],
  ['As per the invoice below, the amount is still open.', '"per" alone is English'],
  ['Legalább egy rövid választ kérünk.', 'Hungarian "legalább" (at least) is not "legal"'],
  ['A legalkalmasabb, a legalacsonyabb és a legalsó egység is rendben van.', 'Hungarian superlatives starting "legal"'],
  ['Köszönöm, hogy értékelte a munkámat.', '"munkámat" folds to "munkamat", but "kamat" is matched as written'],
  ['Our technician collected the old unit.', '"collect" alone is not debt collection'],
  ['A régi egység meghagyásával szereltük fel az újat.', '"meghagyás" alone is keeping, not a payment order'],
  ['Kiszállási díjat nem számolunk fel.', '"számol fel" is charging'],
  ['A felszámolt munkadíj a számlán szerepel.', '"felszámol" alone is charging; only "felszámolási eljárás" counts'],
  ['A fizetés elkerülte a figyelmét? Az elvégzett munka számlája alább látható.', 'an everyday Reminder'],
];

describe('checkWording: collection words, in Reminders', () => {
  it.each(COLLECTION_WORDS)('reminder: %s -> %s', (sentence, found) => {
    expect(check(sentence, reminderRequest)).toEqual({ ok: false, problem: { code: 'collection', found } });
  });

  it.each(NO_COLLECTION)('reminder passes: %s (%s)', (sentence) => {
    expect(check(sentence, reminderRequest)).toEqual({ ok: true });
  });

  it('decision: "végrehajtott" (carried out) is rejected with "végrehajtás" (enforcement); a false rejection is safe', () => {
    expect(check('A végrehajtott munka számlája alább látható.', reminderRequest)).toEqual({ ok: false, problem: { code: 'collection', found: 'végrehajtott' } });
  });

  it('known limit: written without its accent, "munkámat" reads "munkamat", which carries "kamat", and is rejected', () => {
    expect(check('Koszonom, hogy ertekelte a munkamat.', reminderRequest)).toEqual({ ok: false, problem: { code: 'collection', found: 'munkamat' } });
  });

  it('applies to Reminders only: a Nudge may name a law office or ask whether the quote is of interest', () => {
    for (const sentence of ['Ügyvédi irodájuk klímáját is szívesen karbantartjuk.', 'Is our quote still of interest?', 'Our quote covers the court-yard unit too.']) {
      expect(check(sentence, nudgeRequest), sentence).toEqual({ ok: true });
    }
  });
});

describe('checkWording: the words the core supplied stay allowed', () => {
  const lawOffice: WordingRequest = { ...reminderRequest, customer: { name: 'Ezüstfenyő Ügyvédi Iroda', kind: 'company' } };

  it('a collection word in the customer name passes, wherever it stands; a different word still fails', () => {
    expect(check('Tisztelt Ezüstfenyő Ügyvédi Iroda!' + LF + 'Megrendelő: Ezüstfenyő Ügyvédi Iroda', lawOffice)).toEqual({ ok: true });
    expect(check('Az ügyvédi iroda számlája alább látható.', lawOffice)).toEqual({ ok: true });
    expect(check('Ügyvédünk keresi Önöket.', lawOffice)).toEqual({ ok: false, problem: { code: 'collection', found: 'Ügyvédünk' } });
  });

  it('an earlier-message word in the job title passes; one the title does not hold still fails', () => {
    const titled: WordingRequest = { ...nudgeRequest, jobTitle: 'a régi klíma újra beüzemelése' };
    expect(check('A régi klíma újra beüzemeléséről írunk. Újra beüzemeljük.', titled)).toEqual({ ok: true });
    expect(check('Újból írunk a régi klíma újra beüzemeléséről.', titled)).toEqual({ ok: false, problem: { code: 'earlier-message', found: 'Újból' } });
  });

  it('a word the core supplied never counts with another word either', () => {
    const sentence = 'Ajánlatunk a korábbi levélben kért split klíma telepítéséről szól.';
    expect(check(sentence, { ...nudgeRequest, jobTitle: 'a korábbi levélben kért split klíma telepítése' })).toEqual({ ok: true });
    expect(check(sentence, nudgeRequest)).toEqual({ ok: false, problem: { code: 'earlier-message', found: 'korábbi levélben' } });
  });
});

describe('checkWording: where the claim rules run', () => {
  it('after the text, slot and brace rules and the Number guard, before the required slots', () => {
    const claim = 'Ismét írunk, mert ügyvédünk keresi.';
    expect(check(`${claim} Fizessen öt napon belül.`, reminderRequest)).toEqual({ ok: false, problem: { code: 'number-word', found: 'öt' } });
    expect(check(`${claim} Határidő: {quoteDate}`, reminderRequest)).toEqual({ ok: false, problem: { code: 'slot-not-allowed', found: '{quoteDate}' } });
    expect(check(`${claim} {kamat}`, reminderRequest)).toEqual({ ok: false, problem: { code: 'unknown-slot', found: '{kamat}' } });
    expect(check(`${claim} {dueDate`, reminderRequest)).toEqual({ ok: false, problem: { code: 'unmatched-brace', found: '{' } });
    expect(checkWording({ subject: 'Fizetési emlékeztető', body: claim }, reminderRequest)).toEqual({ ok: false, problem: { code: 'earlier-message', found: 'Ismét' } });
  });

  it('the claim rules report the first claim in reading order, the subject before the body, whichever rule it breaks', () => {
    expect(check('Ügyvédünk keresi Önt, ha ismét nem fizet.', reminderRequest)).toEqual({ ok: false, problem: { code: 'collection', found: 'Ügyvédünk' } });
    expect(check('Ismét írunk, mert ügyvédünk keresi.', reminderRequest)).toEqual({ ok: false, problem: { code: 'earlier-message', found: 'Ismét' } });
    expect(checkWording({ subject: 'Újra a számláról', body: 'Ügyvédünk keresi.' + REQUIRED_DETAILS.reminder }, reminderRequest)).toEqual({
      ok: false,
      problem: { code: 'earlier-message', found: 'Újra' },
    });
  });
});

describe('the standard Wordings pass the claim rules', () => {
  const people = [
    { who: customer({ name: 'Kovács Péter', kind: 'person' }), title: 'a régi klíma újra beüzemelése' },
    { who: customer({ name: 'Ezüstfenyő Ügyvédi Iroda', kind: 'company' }), title: 'a tárgyaló klímájának cseréje egy inverteres egységre' },
  ];

  for (const language of ['hu', 'en'] as const) {
    it(`${language}: every Nudge and Reminder step, person and company, is proposed on the standard text with no wording-rejected Entry`, async () => {
      for (const { who, title } of people) {
        const s = setup({ model: failingModel(), invoicing: recordingInvoicing(), language });
        await s.engine.sendQuote({ id: 'Q-1', customer: who, title, netAmount: 100000 });
        await s.engine.sendQuote({ id: 'Q-2', customer: who, title, netAmount: 50000 });
        await s.engine.receiveReply('Q-2', 'Elfogadjuk.');
        await s.engine.decide(s.engine.view().proposals.find((p) => p.kind === 'reply')!.id, { kind: 'reply', verdict: 'win' });
        await s.engine.completeJob('J-Q-2');
        await advanceTo(s.engine, 15);

        expect(s.engine.ledger().filter((e) => e.type === 'wording-rejected'), who.name).toEqual([]);
        const proposals = sendProposals(s.engine);
        expect(proposals.map((p) => `${p.purpose}-${p.step}`).sort(), who.name).toEqual(['nudge-1', 'nudge-2', 'nudge-3', 'reminder-1', 'reminder-2']);
        for (const proposal of proposals) {
          const request: WordingRequest = { purpose: proposal.purpose, step: proposal.step, customer: { name: who.name, kind: who.kind }, jobTitle: title, language };
          expect(proposal.reason).toBe('category-asks');
          expect(checkWording(proposal.wording, request), `${who.name} ${proposal.purpose}-${proposal.step}`).toEqual({ ok: true });
        }
      }
    });
  }
});

describe('an Approver’s edit that makes a claim is refused', () => {
  it('Nudge, earlier message: checkEdit names it; decide throws, records nothing and sends nothing; the Proposal keeps waiting', async () => {
    const { engine, mail } = setup({ model: wordingModel(() => nudgeSaying('Szeretnénk érdeklődni.')) });
    await engine.sendQuote(quote('Q-1'));
    await advanceTo(engine, 2);
    const [waiting] = sendProposals(engine);
    const before = engine.ledger();
    const edited = nudgeSaying('Újra írunk, mert nem kaptunk választ.');

    expect(engine.checkEdit(waiting!.id, edited)).toEqual({ ok: false, problem: { code: 'earlier-message', found: 'Újra' } });
    await expect(engine.decide(waiting!.id, { kind: 'send', verdict: 'approve', edited })).rejects.toThrow('earlier-message "Újra"');
    expect(engine.ledger()).toEqual(before);
    expect(mail.sent).toEqual([]);
    expect(sendProposals(engine)[0]?.status).toBe('waiting');

    await engine.decide(waiting!.id, { kind: 'send', verdict: 'approve', edited: nudgeSaying('Írunk, mert nem kaptunk választ.') });
    expect(mail.sent).toHaveLength(1);
  });

  it('Reminder, collection: refused the same way, with the Invoice’s customer name and title', async () => {
    const { engine, mail } = setup({ model: acceptingModel(() => reminderSaying('Kérjük, rendezze.')), invoicing: recordingInvoicing() });
    await invoiceFor(engine, 'Q-1', 100000, customer({ name: 'Ezüstfenyő Ügyvédi Iroda', kind: 'company' }));
    await advanceTo(engine, 11);
    const [waiting] = sendProposals(engine);
    const before = engine.ledger();
    const edited = reminderSaying('Ha nem fizet, bírósághoz fordulunk.');

    expect(engine.checkEdit(waiting!.id, reminderSaying('Megrendelő: Ezüstfenyő Ügyvédi Iroda.'))).toEqual({ ok: true });
    expect(engine.checkEdit(waiting!.id, edited)).toEqual({ ok: false, problem: { code: 'collection', found: 'bírósághoz' } });
    await expect(engine.decide(waiting!.id, { kind: 'send', verdict: 'approve', edited })).rejects.toThrow('collection "bírósághoz"');
    expect(engine.ledger()).toEqual(before);
    expect(mail.sent).toEqual([]);
    expect(sendProposals(engine)[0]?.status).toBe('waiting');
  });
});

describe('a Model Reminder that mentions debt collection is never sent', () => {
  it('late interest: recorded as wording-rejected with collection, the standard Wording is proposed though reminder-1 goes alone', async () => {
    const wording = reminderSaying('Késedelmi kamatot számolunk fel.');
    const { engine, mail } = setup({ model: acceptingModel(() => wording), invoicing: recordingInvoicing(), alone: allRemindersAlone });
    const invoiceId = await invoiceFor(engine, 'Q-1');
    await advanceTo(engine, 11);

    expect(mail.sent).toEqual([]);
    expect(engine.ledger().filter((e) => e.type === 'wording-rejected')).toEqual([
      expect.objectContaining({ purpose: 'reminder', about: invoiceId, step: 1, wording, problem: { code: 'collection', found: 'kamatot' } }),
    ]);
    expect(sendProposals(engine)).toEqual([
      expect.objectContaining({ status: 'waiting', reason: 'wording-rejected', wording: expect.objectContaining({ subject: 'Fizetési emlékeztető: {invoiceNumber} – Split klíma telepítése' }) }),
    ]);
  });
});
