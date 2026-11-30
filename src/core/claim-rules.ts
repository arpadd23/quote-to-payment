// The Wording check's claim rules: what a Wording may not claim.
//
// - Collection words, in a Reminder: late interest, other charges for paying late and the
//   flat recovery cost, legal steps, lawyers, courts, enforcement and debt collection.
//   Version 1 charges no interest or late charge and takes no legal step; handing an
//   Invoice over is the Approver's escalate Decision, never a Reminder's threat.
// - Earlier-message words, in every Nudge and Reminder. Catch-up or a rejection may have
//   skipped the step before, so no message knows that an earlier one went out.
//
// Words are read as the Number guard reads them: lower case, accents folded (so "ujra" is
// "újra") unless a list says it compares the written form, whole words unless an entry says
// it is a stem. A word the customer name or the job title supplied never counts, alone or
// with another word, since the core put it there. As for the Number guard, a false rejection
// is safe (the standard Wording goes out as a Proposal instead), so a doubtful word is
// rejected and only clearly different words pass.

import { fold, readWords } from './number-guard';
import type { AllowedTokens, ReadWord } from './number-guard';
import type { MessagePurpose, WordingProblem } from './types';

type ClaimCode = 'earlier-message' | 'collection';

/** The purposes each claim rule holds for: collection words in a Reminder, earlier-message words in every message. */
const PURPOSES: Readonly<Record<ClaimCode, readonly MessagePurpose[]>> = {
  collection: ['reminder'],
  'earlier-message': ['nudge', 'reminder'],
};

/**
 * Which form of a word a list is compared with. Most lists compare the folded form, so a
 * Wording cannot slip past by leaving the accents off. A list compares the written form where
 * folding would make an entry collide with another word: "munkámat" (my work) folds to
 * "munkamat", which carries "kamat"; "levél" folds to "level", an English word.
 */
type Form = 'folded' | 'written';

/** A test on one word. */
type WordTest = (word: ReadWord) => boolean;

function formOf(word: ReadWord, form: Form): string {
  return form === 'folded' ? word.folded : word.lower;
}

/** The list entries in the form they are compared in; written with accents for reading. */
function entriesIn(form: Form, entries: readonly string[]): string[] {
  return entries.map((entry) => (form === 'folded' ? fold(entry.toLowerCase()) : entry.toLowerCase()));
}

/** The word is one of `entries`. */
function wordIs(entries: readonly string[], form: Form = 'folded'): WordTest {
  const set = new Set(entriesIn(form, entries));
  return (word) => set.has(formOf(word, form));
}

/** The word starts with one of `stems`. */
function startsWith(stems: readonly string[], form: Form = 'folded'): WordTest {
  const starts = entriesIn(form, stems);
  return (word) => starts.some((stem) => formOf(word, form).startsWith(stem));
}

/** The word contains one of `parts`, in any compound. */
function contains(parts: readonly string[], form: Form = 'folded'): WordTest {
  const inside = entriesIn(form, parts);
  return (word) => inside.some((part) => formOf(word, form).includes(part));
}

/** The word passes one of `tests`. */
function either(...tests: WordTest[]): WordTest {
  return (word) => tests.some((test) => test(word));
}

interface ClaimRule {
  code: ClaimCode;
  /**
   * The index of the claim's last word if a claim starts at `index`, else undefined.
   * `authorsWordAt` gives the word at an index only if it stands in the same sentence as the
   * word at `index` and the Wording's author wrote it, not the core.
   */
  match(index: number, authorsWordAt: (at: number) => ReadWord | undefined): number | undefined;
}

/** One word. */
function oneWord(code: ClaimCode, test: WordTest): ClaimRule {
  return { code, match: (index, authorsWordAt) => (test(authorsWordAt(index)!) ? index : undefined) };
}

/** Words in a row, in one sentence, each passing its own test: "once more", "late payment fee". */
function inARow(code: ClaimCode, ...tests: WordTest[]): ClaimRule {
  return {
    code,
    match: (index, authorsWordAt) =>
      tests.every((test, offset) => {
        const word = authorsWordAt(index + offset);
        return word !== undefined && test(word);
      })
        ? index + tests.length - 1
        : undefined,
  };
}

/** At most this many words may stand between a word for "earlier" and the message word after it. */
const MOST_WORDS_BETWEEN = 2;

/**
 * A word for "earlier" near a word for a message, in one sentence: the message word after it
 * with at most two words between ("korábbi levelünk", "a korábban küldött levelünk", "our
 * previous email"), or right before it ("az emlékeztetőt korábban már elküldtük"). Any further
 * apart, the two belong to different things: "Emlékeztető a korábban küldött árajánlatunkról"
 * reminds about the Quote, which was sent.
 */
function nearMessageWord(code: ClaimCode, earlier: WordTest, message: WordTest): ClaimRule {
  return {
    code,
    match: (index, authorsWordAt) => {
      const word = authorsWordAt(index)!;
      if (earlier(word)) {
        for (let at = index + 1; at <= index + 1 + MOST_WORDS_BETWEEN; at++) {
          const other = authorsWordAt(at);
          if (other !== undefined && message(other)) return at;
        }
      }
      const after = authorsWordAt(index + 1);
      return message(word) && after !== undefined && earlier(after) ? index + 1 : undefined;
    },
  };
}

/** A word for a charge after "late" or "late payment": "late fee", "late payment charges". */
const LATE_CHARGE = startsWith(['fee', 'charge', 'cost']);

/**
 * Every claim rule, in the order a word is classified. Decisions on words that also have an
 * innocent meaning are next to the entry; each entry and each deliberate exclusion has a case
 * in claim-rules.test.ts.
 */
const CLAIM_RULES: readonly ClaimRule[] = [
  // Late interest, in any compound or form ("kamatot", "késedelmikamat-fizetés"). Written,
  // not folded: "kamat" has no accent to leave off, and "munkámat" folds to "munkamat".
  oneWord('collection', contains(['kamat'], 'written')),
  // The other charges for paying late, and the flat recovery cost, in any compound or form
  // ("pénzbírság", "költségátalányt"); version 1 charges and mentions neither. "díj" and
  // "költség" alone are not on the list ("munkadíj" is the labour on the invoiced job,
  // "kiszállási díj" the call-out, "a munka költsége" the job's cost), and "késedelmi" counts
  // only before a word for a charge, so "késedelmi napok" (the days overdue) passes, as does
  // "késedelmes" ("Késedelmes napok száma"). "interest" as a whole word: "interested" passes.
  oneWord('collection', contains(['bírság', 'költségátalány'])),
  oneWord('collection', startsWith(['kötbér', 'penal'])),
  oneWord('collection', wordIs(['interest'])),
  inARow('collection', wordIs(['késedelmi']), startsWith(['díj', 'pótdíj', 'pótlék', 'költség', 'bírság'])),
  inARow('collection', wordIs(['late']), LATE_CHARGE),
  inARow('collection', wordIs(['late']), wordIs(['payment']), LATE_CHARGE),
  inARow('collection', wordIs(['recovery']), startsWith(['cost'])),
  // Legal steps. "legal" and "legally" as whole words: Hungarian superlatives start so
  // ("legalább", "legalacsonyabb"). "per" (lawsuit) is also English ("as per"), so only its own
  // forms. "meghagyás" alone is keeping ("a régi egység meghagyásával") and "felszámol" alone
  // is charging, so only "fizetési meghagyás" and "felszámolási eljárás".
  oneWord('collection', startsWith(['jogi', 'peres', 'perel', 'beperel', 'perindít', 'közjegyz', 'feljelent', 'litigat', 'lawsuit'])),
  oneWord('collection', wordIs(['pert', 'perre', 'perben', 'perbe', 'perrel', 'legal', 'legally', 'sue', 'sued', 'sues', 'suing'])),
  inARow('collection', wordIs(['fizetési']), startsWith(['meghagyás'])),
  inARow('collection', wordIs(['felszámolási']), startsWith(['eljárás'])),
  // Lawyers.
  oneWord('collection', contains(['ügyvéd'])),
  oneWord('collection', startsWith(['jogász', 'lawyer', 'attorney', 'solicitor', 'barrister'])),
  inARow('collection', wordIs(['law']), startsWith(['firm'])),
  // Courts, in any compound ("járásbíróság", "választottbíróság"); "court" as a whole word
  // ("courtesy", "courteous").
  oneWord('collection', contains(['bíróság'])),
  oneWord('collection', startsWith(['bírói', 'törvényszék', 'tribunal'])),
  oneWord('collection', wordIs(['bíró', 'court', 'courts'])),
  // Enforcement and debt collection, in any compound ("adósságbehajtás"). Decision:
  // "végrehajt" is also "carry out" ("a végrehajtott munka"), rejected with it; "behajt" is
  // also "drive in". "tartozás", "követelés" and "debt" alone name what is owed and pass, and
  // "collect" alone is everyday ("collected the old unit").
  oneWord('collection', contains(['végrehajt', 'behajt', 'követeléskezel', 'inkassz'])),
  oneWord('collection', startsWith(['enforc', 'bailiff', 'garnish', 'repossess'])),
  inARow('collection', wordIs(['debt']), startsWith(['collect', 'recover'])),
  inARow('collection', wordIs(['collection', 'collections']), wordIs(['agency', 'agencies'])),

  // "ismét" and every word built on it, with "meg" too: "ismételt", "ismételten", "ismétlés",
  // "ismétlődő", "megismételjük".
  oneWord('earlier-message', startsWith(['ismét', 'megismét'])),
  // Whole words: "against" is another word, and a compound with "újra" names an action
  // ("újratöltés", a refrigerant refill, is a job), except "újraküld" and "resend".
  // "újbóli" passes, a known limit pinned in claim-rules.test.ts, because its one recorded use
  // says something true about the Quote.
  oneWord('earlier-message', wordIs(['újra', 'újból', 'újfent', 'megint', 'megintcsak', 'again'])),
  oneWord('earlier-message', startsWith(['újraküld', 'resend'])),
  inARow('earlier-message', wordIs(['once']), wordIs(['more'])),
  // "korábbi", "korábban", "előző", "előzőleg", "legutóbbi", "previous", "previously",
  // "earlier", "prior", "last" only near a word for a message: a noun, never the verb
  // ("emlékeztetni", "megkeresni" say what this message does). A hyphen splits "e-mail", so
  // "mail" is a message word too. "levél" is compared as written where its accent sits
  // ("levél", "levélben") and folded where it has none ("levelünk", "levelet"), so the
  // English "level" is not a message word.
  nearMessageWord(
    'earlier-message',
    either(startsWith(['korább', 'előző', 'legutóbb', 'previous']), wordIs(['earlier', 'prior', 'last'])),
    either(
      startsWith(['emlékeztető', 'megkeresés', 'felszólítás', 'üzenet', 'email', 'mail', 'reminder', 'message', 'letter']),
      startsWith(['levél'], 'written'),
      startsWith(['levele', 'levelé', 'levelü']),
    ),
  ),
];

/**
 * The first claim in `text` (slots already removed), in reading order, that a Wording of
 * `purpose` may not make. Within one word, the rules rank in CLAIM_RULES order.
 */
export function findClaim(text: string, purpose: MessagePurpose, allowed: AllowedTokens): WordingProblem | undefined {
  const { source, words } = readWords(text);
  const rules = CLAIM_RULES.filter((rule) => PURPOSES[rule.code].includes(purpose));
  /** A word the Wording's author wrote, not one the core supplied. */
  const writtenByAuthor = (word: ReadWord) => !allowed.has(word.lower);
  for (let index = 0; index < words.length; index++) {
    const word = words[index]!;
    if (!writtenByAuthor(word)) continue;
    const authorsWordAt = (at: number) => {
      const other = words[at];
      return other !== undefined && other.sentence === word.sentence && writtenByAuthor(other) ? other : undefined;
    };
    for (const rule of rules) {
      const last = rule.match(index, authorsWordAt);
      if (last !== undefined) return { code: rule.code, found: source.slice(word.from, words[last]!.to) };
    }
  }
  return undefined;
}
