// The Number guard: the check behind ADR 0001 and never-event 4. A Wording may carry words
// only; every Amount, date and count reaches a customer through a slot the core fills.
//
// Known limits. The guard reads words, not meaning:
// - It cannot catch a number said without a number: "the price we discussed last time
//   minus the usual" passes, and so do vague quantities ("néhány", "pár", "a few", "a couple").
// - Relative-day words ("holnap", "tomorrow", "next week", "a jövő hónapban"), seasons
//   and holidays are out of scope and pass ("jövő héten" fails only because of "hét").
// - "egy" and "one" pass in every meaning, also as a number. Ordinals pass where the
//   cardinal lists do not catch them: "első", "második", "first", "second" and "third", and
//   a few that share the stem, such as "ninth" and "tenth". Most that share a stem are
//   rejected: in Hungarian every one from "harmadik" to "tizedik", in English "fourth" to
//   "eighth". Roman numerals are out of scope.
// - A number word hidden by a typo passes: "haromm", "tizz", "t i z" with spaces, a hyphen
//   inside the word, or look-alike letters from another script. A missing accent does not
//   hide one: "harom" and "pentekig" are caught.
// - Numbers in scripts without decimal digits (Chinese numerals, Ethiopic numbers) pass.
// - A word the customer name or job title supplied is allowed everywhere in the Wording:
//   with the title "2 db split klíma", "2 napon belül" passes.

import type { WordingProblem } from './types';

// Combining marks: part of the letter before them, and what folding drops.
const COMBINING_MARKS: readonly (readonly [number, number])[] = [
  [0x300, 0x36f], [0x1ab0, 0x1aff], [0x1dc0, 0x1dff], [0x20d0, 0x20ff], [0xfe20, 0xfe2f],
];

/** Lower-cased, compatibility-normalized token texts the core itself supplied. */
export type AllowedTokens = ReadonlySet<string>;

type TokenKind = 'word' | 'digits' | 'symbol';

interface Token {
  kind: TokenKind;
  /** Lower case, after compatibility normalization (a full-width digit is a digit here). */
  lower: string;
  /** Where the token stands in the text as given (after canonical composition). */
  from: number;
  to: number;
}

interface Scanned {
  source: string;
  tokens: Token[];
}

/** The tokens of the customer name and the job title: wherever they appear, the core put them there. */
export function allowedTokensOf(texts: readonly string[]): AllowedTokens {
  return new Set(texts.flatMap((text) => scan(text).tokens.map((token) => token.lower)));
}

/** A word as the guard reads it, for the Wording check's other rules on words. */
export interface ReadWord {
  /** Lower case, after compatibility normalization: the form AllowedTokens holds. */
  lower: string;
  /** Lower case, accents dropped. */
  folded: string;
  /** Where the word stands in `source`. */
  from: number;
  to: number;
  /** How many sentences come before it: a full stop, question or exclamation mark, or a line break ends one. */
  sentence: number;
}

/**
 * The words of `text` (slots already removed), read exactly as the guard reads them: an
 * invisible character does not split a word, a decomposed accent is part of its letter.
 * Digits and symbols are not words; a hyphen splits "e-mail" into "e" and "mail".
 */
export function readWords(text: string): { source: string; words: ReadWord[] } {
  const { source, tokens } = scan(text);
  const words: ReadWord[] = [];
  let sentence = 0;
  tokens.forEach((token, index) => {
    if (index > 0 && startsSentence(source, tokens, index)) sentence++;
    if (token.kind === 'word') words.push({ lower: token.lower, folded: fold(token.lower), from: token.from, to: token.to, sentence });
  });
  return { source, words };
}

/**
 * The first thing in `text` (slots already removed) that is a number of its own, if any, in
 * reading order. Within one word the codes rank percent, currency, discount, date-word,
 * number-word, so "százalék" is a percent before it is "száz".
 */
export function findNumberOfItsOwn(text: string, allowed: AllowedTokens): WordingProblem | undefined {
  const { source, tokens } = scan(text);
  const found = (first: Token, last: Token = first) => source.slice(first.from, last.to);
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!;
    const phrase = phraseAt(tokens, index, allowed);
    if (phrase) return { code: phrase.code, found: found(token, tokens[index + phrase.words.length - 1]) };
    if (allowed.has(token.lower)) continue;

    if (token.kind === 'digits') return { code: 'digit', found: found(token) };
    if (token.kind === 'symbol') {
      const codePoint = token.lower.codePointAt(0) ?? 0;
      if (PERCENT_SIGNS.has(codePoint)) return { code: 'percent', found: found(token) };
      if (inRanges(CURRENCY_SIGNS, codePoint)) return { code: 'currency', found: found(token) };
      continue;
    }
    const context: WordContext = {
      word: { lower: token.lower, folded: fold(token.lower) },
      previous: previousWord(tokens, index),
      capitalized: found(token) !== token.lower,
      startsSentence: startsSentence(source, tokens, index),
    };
    const rule = WORD_RULES.find((candidate) => candidate.matches(context));
    if (rule) return { code: rule.code, found: found(token) };
  }
  return undefined;
}

type WordCode = 'percent' | 'currency' | 'discount' | 'date-word' | 'number-word';

interface Word {
  /** Lower case, accents kept. */
  lower: string;
  /** Lower case, accents dropped: "péntekig" and "pentekig" alike read "pentekig". */
  folded: string;
}

interface WordContext {
  word: Word;
  /** The word before this one, folded, if the token before it is a word. */
  previous: string | undefined;
  capitalized: boolean;
  startsSentence: boolean;
}

interface WordRule {
  code: WordCode;
  matches(context: WordContext): boolean;
}

/**
 * Which form of a word a list is compared with. Most lists compare the folded form, so a
 * Wording cannot slip past by leaving the accents off. A list compares the written form
 * where folding would make the number collide with an everyday word: "ezer" (thousand) and
 * "ezért" (therefore) fold alike, "hat" (six) and "hát" (well) too, "fél" (half) and "fel"
 * (up). Those numbers are written without accents anyway, or the unaccented spelling is its
 * own word, so comparing the written form gives up nothing a Model would write.
 */
type Form = 'folded' | 'written';

function formOf(word: Word, form: Form): string {
  return form === 'folded' ? word.folded : word.lower;
}

/** The list entries in the form they are compared in; written with accents for reading. */
function prepare(form: Form, entries: readonly string[]): string[] {
  return entries.map((entry) => (form === 'folded' ? fold(entry.toLowerCase()) : entry.toLowerCase()));
}

/** The word, in `form`, is one of `entries`. */
function isOneOf(code: WordCode, form: Form, entries: readonly string[]): WordRule {
  const set = new Set(prepare(form, entries));
  return { code, matches: ({ word }) => set.has(formOf(word, form)) };
}

/** The word, in `form`, starts with one of `stems` and with none of `except`. */
function startsWithOneOf(code: WordCode, form: Form, stems: readonly string[], except: readonly string[] = []): WordRule {
  const starts = prepare(form, stems);
  const unless = prepare(form, except);
  return {
    code,
    matches: ({ word }) => {
      const text = formOf(word, form);
      return starts.some((stem) => text.startsWith(stem)) && !unless.some((stem) => text.startsWith(stem));
    },
  };
}

/** The word, in `form`, contains one of `parts` and none of `except`. */
function containsOneOf(code: WordCode, form: Form, parts: readonly string[], except: readonly string[] = []): WordRule {
  const inside = prepare(form, parts);
  const unless = prepare(form, except);
  return {
    code,
    matches: ({ word }) => {
      const text = formOf(word, form);
      return inside.some((part) => text.includes(part)) && !unless.some((part) => text.includes(part));
    },
  };
}

/**
 * For a short number that is also the start of everyday words: the word is the number with
 * one of its own endings, or the number followed by a unit or a larger number in one
 * compound ("hatnapos", "ötezer"). Anything else that merely starts with the same letters
 * ("hatás", "ötlet") is a different word.
 */
function numberWithEndings(form: Form, stem: string, endings: readonly string[]): WordRule {
  const [base] = prepare(form, [stem]);
  const tails = new Set(prepare(form, endings));
  const heads = prepare(form, COMPOUND_HEADS);
  return {
    code: 'number-word',
    matches: ({ word }) => {
      const text = formOf(word, form);
      if (base === undefined || !text.startsWith(base)) return false;
      const rest = text.slice(base.length);
      return tails.has(rest) || heads.some((head) => rest.startsWith(head));
    },
  };
}

/** What may follow a number inside one Hungarian compound word: units of time and count, larger numbers. */
const COMPOUND_HEADS = [
  'nap', 'hét', 'het', 'hónap', 'hav', 'év', 'óra', 'órá', 'perc', 'szor', 'szer', 'ször', 'féle', 'ezer', 'ezr',
  'száz', 'milli', 'darab', 'db', 'fő', 'részlet', 'alkalom', 'alkalm', 'személy',
];

interface Phrase {
  code: WordCode;
  /** Folded words in a row. */
  words: readonly string[];
}

/**
 * Discounts and percents that are only clear across words. A phrase made only of words the
 * core supplied passes, like any single such word.
 */
const PHRASES: readonly Phrase[] = [
  { code: 'percent', words: ['per', 'cent'] },
  { code: 'discount', words: ['free', 'of', 'charge'] },
  { code: 'discount', words: ['for', 'free'] },
  { code: 'discount', words: ['at', 'no', 'cost'] },
  { code: 'discount', words: ['at', 'no', 'extra', 'cost'] },
  { code: 'discount', words: ['no', 'charge'] },
  { code: 'discount', words: ['no', 'extra', 'charge'] },
  { code: 'discount', words: ['without', 'charge'] },
  { code: 'discount', words: ['money', 'off'] },
  { code: 'discount', words: ['on', 'sale'] },
  { code: 'discount', words: ['sale', 'price'] },
  { code: 'discount', words: ['special', 'price'] },
  { code: 'discount', words: ['better', 'price'] },
  { code: 'discount', words: ['lower', 'price'] },
  { code: 'discount', words: ['reduced', 'price'] },
  { code: 'discount', words: ['price', 'reduction'] },
  { code: 'discount', words: ['price', 'cut'] },
  { code: 'discount', words: ['dij', 'nelkul'] },
  { code: 'discount', words: ['koltseg', 'nelkul'] },
];

function phraseAt(tokens: readonly Token[], index: number, allowed: AllowedTokens): Phrase | undefined {
  return PHRASES.find((phrase) => {
    const run = tokens.slice(index, index + phrase.words.length);
    if (run.length < phrase.words.length) return false;
    const matches = run.every((token, offset) => token.kind === 'word' && fold(token.lower) === phrase.words[offset]);
    return matches && !run.every((token) => allowed.has(token.lower));
  });
}

// Percent signs that survive compatibility normalization: %, the Arabic percent sign, per
// mille and per ten thousand. Full-width and small forms normalize to the plain sign.
const PERCENT_SIGNS: ReadonlySet<number> = new Set([0x25, 0x66a, 0x2030, 0x2031]);

// Unicode general category Sc (currency symbols), Unicode 16, as inclusive ranges. The
// Currency Symbols block is taken whole (to 0x20cf) so a sign added to it later is caught.
const CURRENCY_SIGNS: readonly (readonly [number, number])[] = [
  [0x24, 0x24], [0xa2, 0xa5], [0x58f, 0x58f], [0x60b, 0x60b], [0x7fe, 0x7ff], [0x9f2, 0x9f3], [0x9fb, 0x9fb],
  [0xaf1, 0xaf1], [0xbf9, 0xbf9], [0xe3f, 0xe3f], [0x17db, 0x17db], [0x20a0, 0x20cf], [0xa838, 0xa838],
  [0xfdfc, 0xfdfc], [0xfe69, 0xfe69], [0xff04, 0xff04], [0xffe0, 0xffe1], [0xffe5, 0xffe6], [0x11fdd, 0x11fe0],
  [0x1e2ff, 0x1e2ff], [0x1ecb0, 0x1ecb0],
];

/** "Free" offers a free service unless it is "feel free". */
const FREE: WordRule = {
  code: 'discount',
  matches: ({ word, previous }) => word.folded === 'free' && previous !== 'feel',
};

// "May" is the month only where the modal verb cannot stand: after a preposition of time, or
// capitalized inside a sentence. Lower-case "may" after a subject ("it may help") is the verb.
const BEFORE_A_MONTH = new Set(['in', 'by', 'until', 'till', 'before', 'after', 'since', 'from', 'during', 'through', 'of', 'early', 'late', 'mid', 'end', 'next', 'last', 'on']);

const MAY: WordRule = {
  code: 'date-word',
  matches: ({ word, previous, capitalized, startsSentence }) =>
    word.folded === 'may' && ((previous !== undefined && BEFORE_A_MONTH.has(previous)) || (capitalized && !startsSentence)),
};

/**
 * Every word list, in the order a word is classified. Decisions on words that are numbers
 * and everyday words at once are next to the entry; the rule is that a false rejection is
 * safe (the standard Wording goes out as a Proposal instead) and a false acceptance is
 * never-event 4, so a doubtful bare word is rejected and only clearly different words pass.
 */
const WORD_RULES: readonly WordRule[] = [
  // Percent. "százalék" in any compound or form ("százalékos", "tízszázalékos").
  containsOneOf('percent', 'folded', ['százalék', 'percent', 'procent']),

  // Currency. "forint" in any form or compound ("forintot", "forintos", "ötforintos").
  containsOneOf('currency', 'folded', ['forint']),
  // "euró" and its forms, but not "Európa", "európai", "European".
  startsWithOneOf('currency', 'folded', ['euró', 'dollár', 'fillér'], ['európ']),
  // Codes and short words as whole words only: "ft" must not catch "Kft". "font" is the
  // pound in Hungarian, but "fontos" (important) is everyday, so only the money forms of it.
  isOneOf('currency', 'folded', [
    'ft', 'huf', 'eur', 'usd', 'gbp', 'chf', 'cent', 'cents', 'penny', 'pence', 'pound', 'pounds', 'sterling',
    'font', 'fontot', 'fontért', 'fonttal', 'fontban',
  ]),

  // Discounts and free services, in any compound ("árengedmény", "kedvezményes").
  containsOneOf('discount', 'folded', [
    'kedvezm', 'engedm', 'ingyen', 'díjmentes', 'térítésmentes', 'költségmentes', 'díjtalan', 'leáraz', 'árcsökkent',
    'discount', 'rebate',
  ]),
  // "akció" (a sale) only at the start: "tranzakció" (transaction) is everyday in payment mail.
  // "kedvező" (favourable) passes; "kedvezőbb" (more favourable) promises a better price.
  startsWithOneOf('discount', 'folded', ['akció', 'kedvezőbb', 'olcsóbb', 'complimentary', 'gratis', 'cheaper', 'freebie']),
  FREE,

  // Weekdays and months in both languages, in any form ("pénteken", "júniusban", "Fridays").
  // Decision: "hétvége" (weekend) and "hétköznap" (weekday, also "ordinary") name days of
  // the week, so they are date words; "hétköznapi" (everyday) is rejected with them.
  // "szombat" also starts the town "Szombathely": rejected unless it is in the name or title.
  startsWithOneOf('date-word', 'folded', [
    'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat', 'vasárnap', 'hétvég', 'hétköznap',
    'január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október',
    'november', 'december',
    'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
    'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october',
  ]),
  // Abbreviations as whole words. "sat" and "sun" are everyday English words and pass;
  // Hungarian one-letter weekday marks (H, K, P, V) are out of scope.
  isOneOf('date-word', 'folded', [
    'jan', 'feb', 'febr', 'márc', 'ápr', 'máj', 'jún', 'júl', 'aug', 'szept', 'sep', 'sept', 'okt', 'oct', 'nov', 'dec',
    'mon', 'tue', 'tues', 'wed', 'weds', 'thu', 'thur', 'thurs', 'fri', 'csüt',
  ]),
  MAY,

  // Hungarian numbers whose every compound and form is a number ("tízezer", "kettőt",
  // "negyed", "nyolcvan"). Exceptions: "kétség" and "kételkedik" (doubt), "ketrec" (cage),
  // and "harmónia" pass. "harmat" (dew) folds like "hármat" (three) and is rejected.
  startsWithOneOf('number-word', 'folded', [
    'két', 'kett', 'három', 'hárm', 'négy', 'nyolc', 'kilenc', 'tíz', 'húsz', 'hússz', 'ötven', 'hatvan', 'száz',
    'millió', 'milliárd', 'billió', 'tucat', 'másfél', 'nulla', 'felez', 'félár',
  ], ['kétség', 'kétel', 'ketrec', 'ketchup', 'harmon']),
  // "hét" is seven and week: the bare word is rejected, and so is every word starting with
  // it ("hete", "hetente", "hetven"); no everyday Hungarian word outside the two starts so.
  startsWithOneOf('number-word', 'folded', ['hét']),
  // Larger numbers inside any compound ("néhányezres", "egymillió", "pármillió").
  // Written, not folded: "ezért" (therefore) folds to "ezert", which starts with "ezer".
  // "rezervál" (reserve) carries "ezer" by accident and passes.
  containsOneOf('number-word', 'written', ['ezer', 'ezr', 'száz'], ['rezerv']),
  containsOneOf('number-word', 'folded', ['millió', 'milliárd', 'billió', 'trillió']),
  // "fél" is half, and also "is afraid": the bare word is rejected, with "félév", "féláron".
  // "félre" (aside, "félreértés"), "félelem" (fear) and "félt" (worried) pass. Unaccented
  // "fel" (up, "hívjon fel") is everyday and passes; "felé" (towards) passes, while "fele"
  // and its forms (half of it) are rejected.
  startsWithOneOf('number-word', 'written', ['fél'], ['félre', 'félel', 'félt']),
  isOneOf('number-word', 'written', ['fele', 'felét', 'felére', 'felén', 'felével', 'feléből', 'felénél', 'feléig']),
  // "hat" is six and "affects": the bare word and its number forms are rejected ("hatot",
  // "hatszor", "hatnapos"), while "hatás", "hatással", "hatékony", "határidő", "hatott" pass.
  numberWithEndings('written', 'hat', [
    '', 'ot', 'os', 'osa', 'osat', 'osok', 'an', 'tal', 'odik', 'odika', 'odikán', 'odikáig', 'od', 'oda', 'odát', 'ig',
    'ra', 'ban', 'ból', 'ról', 'tól', 'nál', 'hoz', 'ért', 'kor', 'on',
  ]),
  // "öt" is five and starts "ötlet" (idea) and "ötvöz" (combine), which pass. Folded, so
  // "ot" is caught too; "ott" (there), "otthon" (home) and "óta" (since) still pass.
  numberWithEndings('folded', 'öt', [
    '', 'öt', 'ös', 'öse', 'ösét', 'ösök', 'en', 'tel', 'ödik', 'ödike', 'ödikén', 'ödikéig', 'öd', 'öde', 'ödét', 'ig',
    're', 'ben', 'ből', 'ről', 'től', 'nél', 'höz', 'ért', 'kor', 'ön', 'nek',
  ]),

  // English numbers. Whole words where the letters start everyday words ("ten" and "tenant",
  // "forty" and "fortune"); stems where they do not ("seventeen", "fifty", "hundreds").
  // "one", "a" and "an" are articles. Ordinals are out of scope ("second", "third" pass),
  // though some share a stem with their cardinal and are rejected ("fourth", "fifth").
  isOneOf('number-word', 'folded', ['two', 'twos', 'ten', 'tens', 'tenfold', 'forty', 'fortieth', 'forties', 'twice', 'thrice', 'halves']),
  startsWithOneOf('number-word', 'folded', [
    'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'eleven', 'twelve', 'twent', 'thirt', 'fift', 'hundred',
    'thousand', 'million', 'billion', 'trillion', 'dozen', 'half', 'quarter', 'zero', 'twofold', 'fortnight',
  ]),
];

function previousWord(tokens: readonly Token[], index: number): string | undefined {
  const before = tokens[index - 1];
  return before?.kind === 'word' ? fold(before.lower) : undefined;
}

/** At the very start, after a full stop, question or exclamation mark, or on a new line. */
function startsSentence(source: string, tokens: readonly Token[], index: number): boolean {
  const before = tokens[index - 1];
  if (before === undefined) return true;
  if (source.slice(before.to, tokens[index]!.from).includes(String.fromCharCode(10))) return true;
  return before.kind === 'symbol' && ['.', '!', '?'].includes(before.lower);
}

/** The text with its accents dropped: "péntekig" and "pentekig" alike read "pentekig". */
export function fold(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFD')) {
    if (!inRanges(COMBINING_MARKS, ch.codePointAt(0) ?? 0)) out += ch;
  }
  return out.normalize('NFC');
}

// Unicode general category Nd (decimal digits), Unicode 17, as inclusive ranges. Written out
// rather than asked of the runtime so the guard decides the same in every browser and in Node.
const DECIMAL_DIGITS: readonly (readonly [number, number])[] = [
  [0x30, 0x39], [0x660, 0x669], [0x6f0, 0x6f9], [0x7c0, 0x7c9], [0x966, 0x96f], [0x9e6, 0x9ef], [0xa66, 0xa6f],
  [0xae6, 0xaef], [0xb66, 0xb6f], [0xbe6, 0xbef], [0xc66, 0xc6f], [0xce6, 0xcef], [0xd66, 0xd6f], [0xde6, 0xdef],
  [0xe50, 0xe59], [0xed0, 0xed9], [0xf20, 0xf29], [0x1040, 0x1049], [0x1090, 0x1099], [0x17e0, 0x17e9],
  [0x1810, 0x1819], [0x1946, 0x194f], [0x19d0, 0x19d9], [0x1a80, 0x1a89], [0x1a90, 0x1a99], [0x1b50, 0x1b59],
  [0x1bb0, 0x1bb9], [0x1c40, 0x1c49], [0x1c50, 0x1c59], [0xa620, 0xa629], [0xa8d0, 0xa8d9], [0xa900, 0xa909],
  [0xa9d0, 0xa9d9], [0xa9f0, 0xa9f9], [0xaa50, 0xaa59], [0xabf0, 0xabf9], [0xff10, 0xff19], [0x104a0, 0x104a9],
  [0x10d30, 0x10d39], [0x10d40, 0x10d49], [0x11066, 0x1106f], [0x110f0, 0x110f9], [0x11136, 0x1113f],
  [0x111d0, 0x111d9], [0x112f0, 0x112f9], [0x11450, 0x11459], [0x114d0, 0x114d9], [0x11650, 0x11659],
  [0x116c0, 0x116c9], [0x116d0, 0x116e3], [0x11730, 0x11739], [0x118e0, 0x118e9], [0x11950, 0x11959],
  [0x11bf0, 0x11bf9], [0x11c50, 0x11c59], [0x11d50, 0x11d59], [0x11da0, 0x11da9], [0x11de0, 0x11de9],
  [0x11f50, 0x11f59], [0x16130, 0x16139], [0x16a60, 0x16a69], [0x16ac0, 0x16ac9], [0x16b50, 0x16b59],
  [0x16d70, 0x16d79], [0x1ccf0, 0x1ccf9], [0x1d7ce, 0x1d7ff], [0x1e140, 0x1e149], [0x1e2f0, 0x1e2f9],
  [0x1e4f0, 0x1e4f9], [0x1e5f1, 0x1e5fa], [0x1e950, 0x1e959], [0x1fbf0, 0x1fbf9],
];

// Characters that render as nothing. A Model could put one inside a word ("ingy" + soft
// hyphen + "enes") and split it in two for the guard while the customer reads one word.
const INVISIBLE: ReadonlySet<number> = new Set([
  0xad, 0x34f, 0x61c, 0x115f, 0x1160, 0x17b4, 0x17b5, 0x180e, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f,
  0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064, 0x3164, 0xfeff, 0xffa0,
]);

function inRanges(ranges: readonly (readonly [number, number])[], codePoint: number): boolean {
  return ranges.some(([low, high]) => codePoint >= low && codePoint <= high);
}

function kindOf(ch: string): TokenKind | 'space' {
  const codePoint = ch.codePointAt(0) ?? 0;
  if (inRanges(DECIMAL_DIGITS, codePoint)) return 'digits';
  if (ch.trim() === '') return 'space';
  if (ch.toLowerCase() !== ch.toUpperCase() || inRanges(COMBINING_MARKS, codePoint)) return 'word';
  return 'symbol';
}

/**
 * Splits text into words, digit runs and single symbols. Each code point is compatibility-
 * normalized on its own (a full-width "１" reads as "1", "½" as "1⁄2", "ｆｔ" as "ft"), and
 * remembers where it came from, so `found` quotes the Wording as written.
 */
function scan(text: string): Scanned {
  const source = text.normalize('NFC');
  const tokens: Token[] = [];
  let current: { kind: TokenKind; text: string; from: number; to: number } | undefined;
  const close = () => {
    if (current) tokens.push({ kind: current.kind, lower: current.text.toLowerCase(), from: current.from, to: current.to });
    current = undefined;
  };

  let offset = 0;
  for (const original of source) {
    const from = offset;
    offset += original.length;
    const codePoint = original.codePointAt(0) ?? 0;
    if (INVISIBLE.has(codePoint)) continue;
    // A currency sign is judged as itself: some normalize to letters ("₨" to "Rs").
    const normalized = inRanges(CURRENCY_SIGNS, codePoint) ? original : original.normalize('NFKC');
    for (const ch of normalized) {
      const kind = kindOf(ch);
      if (kind === 'space') {
        close();
        continue;
      }
      if (current && current.kind === kind && kind !== 'symbol') {
        current.text += ch;
        current.to = offset;
        continue;
      }
      close();
      current = { kind, text: ch, from, to: offset };
    }
  }
  close();
  return { source, tokens };
}
