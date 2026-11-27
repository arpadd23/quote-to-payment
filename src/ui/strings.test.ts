import { describe, expect, it } from 'vitest';
import { startDemo } from '../demo/driver';
import { SECTION_IDS } from './landing';
import { chooseModel } from './model-source';
import { placesOf } from './rich';
import { strings } from './strings';

type Leaf = { path: string; value: unknown };

function leaves(node: unknown, path = ''): Leaf[] {
  if (typeof node === 'object' && node !== null) {
    return Object.entries(node).flatMap(([key, value]) => leaves(value, path ? `${path}.${key}` : key));
  }
  return [{ path, value: node }];
}

/** A Plural is checked with the counts that pick different forms. */
function textsOf(value: unknown): string[] {
  if (typeof value === 'function') return [0, 1, 2, 5].map((n) => (value as (n: number) => string)(n));
  return [value as string];
}

const hu = leaves(strings.hu);
const en = leaves(strings.en);

describe('strings', () => {
  it('has the same keys in both languages', () => {
    expect(hu.map((leaf) => leaf.path)).toEqual(en.map((leaf) => leaf.path));
  });

  it('has no empty value in either language', () => {
    for (const leaf of [...hu, ...en]) {
      for (const text of textsOf(leaf.value)) {
        expect(typeof text, leaf.path).toBe('string');
        expect(text.trim(), leaf.path).not.toBe('');
      }
    }
  });

  it('uses the same places in a template in both languages', () => {
    for (const [index, leaf] of hu.entries()) {
      const other = en[index];
      if (!other) throw new Error(`No English for ${leaf.path}`);
      const huPlaces = textsOf(leaf.value).map((text) => [...new Set(placesOf(text))].sort());
      const enPlaces = textsOf(other.value).map((text) => [...new Set(placesOf(text))].sort());
      expect(enPlaces, leaf.path).toEqual(huPlaces);
    }
  });

  it('has no digit inside a sentence, except where the plan words it so', () => {
    // Numbers belong in places, filled by code. The two exceptions are fixed examples, and the
    // landing copy around the demo states the rules and sourced figures in words a visitor reads
    // (docs/landing-copy.md); that its rule numbers are the engine's is checked below.
    const allowed = new Set([
      'proposals.reply.agreedInvalid',
      'closing.restartHint',
    ]);
    for (const leaf of [...hu, ...en]) {
      if (allowed.has(leaf.path) || leaf.path.startsWith('landing.')) continue;
      for (const text of textsOf(leaf.value)) expect(/[0-9]/.test(text), `${leaf.path}: ${text}`).toBe(false);
    }
  });

  it('uses the page plan wording for the actions', () => {
    expect(strings.hu.header.nextDay).toBe('Következő nap');
    expect(strings.hu.header.restart).toBe('Újrakezdés');
    expect(strings.hu.header.autoplay).toBe('Lejátszás magától');
    expect(strings.hu.proposals.send.approve).toBe('Jóváhagyom és elküldöm');
    expect(strings.hu.proposals.send.edit).toBe('Szerkesztem');
    expect(strings.hu.proposals.send.reject).toBe('Nem küldöm');
    expect(strings.hu.proposals.reply.win).toBe('Megnyertük');
    expect(strings.hu.proposals.reply.lose).toBe('Elveszett');
    expect(strings.hu.proposals.reply.keepOpen).toBe('Nyitva marad');
    expect(strings.hu.proposals.empty).toBe('Ma nincs mit jóváhagynod. Nyomd meg a Következő nap gombot.');
  });
});

describe('the landing copy', () => {
  it('names the same sections in both languages, in page order, with the one id set', () => {
    for (const lang of ['hu', 'en'] as const) {
      expect(Object.keys(strings[lang].landing.nav), lang).toEqual([...SECTION_IDS]);
    }
  });

  it('uses the nav labels of docs/landing-copy.md', () => {
    expect(Object.values(strings.hu.landing.nav)).toEqual([
      'A probléma',
      'A megoldás',
      'Hogyan működik',
      'Próbáld ki',
      'Mások és mi',
      'Miért mi',
      'Bevezetés',
    ]);
    expect(Object.values(strings.en.landing.nav)).toEqual([
      'The problem',
      'The solution',
      'How it works',
      'Try it',
      'Alternatives',
      'Why us',
      'Getting started',
    ]);
    expect(strings.hu.landing.backToTop).toBe('Vissza a tetejére');
    expect(strings.en.landing.backToTop).toBe('Back to top');
  });

  it('takes the hero and section headings verbatim from the copy', () => {
    expect(strings.hu.landing.hero.title).toBe('Az árajánlat nem vész el, a számla nem marad kifizetetlen.');
    expect(strings.en.landing.hero.title).toBe('No quote goes unanswered. No invoice is forgotten.');
    expect(strings.hu.landing.problem.heading).toBe('Az ajánlat elmegy, aztán csend.');
    expect(strings.en.landing.solution.heading).toBe('One system that follows the money all the way.');
    expect(strings.hu.landing.how.heading).toBe('Ki mit csinál.');
    expect(strings.hu.landing.how.replies.title).toBe('Az ügyfél válasza.');
    expect(strings.en.landing.demo.heading).toBe('Try it: you are the owner.');
    expect(strings.hu.landing.alternatives.heading).toBe('Mit kínálnak mások?');
    expect(strings.en.landing.whyUs.heading).toBe('Why choose this?');
    expect(strings.hu.landing.gettingStarted.heading).toBe('Hogyan indulunk?');
  });

  it('has the comparison table of the copy: five alternatives and ours, five columns each', () => {
    for (const lang of ['hu', 'en'] as const) {
      const t = strings[lang].landing.alternatives;
      expect(t.columns, lang).toHaveLength(5);
      expect(t.rows.map((row) => row.name), lang).toEqual(['Számlázz.hu, Billingo', 'MiniCRM', 'Jobber, ServiceM8', 'Chaser, Upflow', 'n8n, Make, Zapier']);
      for (const row of [...t.rows, t.ours]) expect(row.cells, `${lang} ${row.name}`).toHaveLength(5);
      expect(t.ours.name, lang).toBe(lang === 'hu' ? 'Ez a rendszer' : 'This system');
    }
    expect(strings.hu.landing.alternatives.rows[3]?.cells[4]).toBe('Magyar számlázót nem sorolnak fel; havi 239 eurótól (Chaser).');
    expect(strings.en.landing.alternatives.ours.cells[3]).toBe('Yes, per message type; autonomy has to be earned.');
  });

  it('states the demo engine’s own rules, so the page cannot promise what the demo does not do', async () => {
    // The Rules the page's demo runs with, read through the core's interface as App starts it.
    const demo = await startDemo({ model: chooseModel('hu').model, language: 'hu' });
    const r = demo.engine.rules();
    const [n1, n2, n3] = r.nudgeDays;
    const [r1, r2] = r.reminderDaysPastDue;
    const hu = strings.hu.landing.solution.steps;
    const en = strings.en.landing.solution.steps;
    expect(hu[0].does).toContain(`${n1}, ${n2} és ${n3} nap után`);
    expect(en[0].does).toContain(`${n1}, ${n2} and ${n3} days`);
    expect(hu[2].does).toContain(`${r.vatPercent}% áfával, ${r.paymentTermDays} napos határidővel`);
    expect(en[2].does).toContain(`${r.vatPercent}% VAT and ${r.paymentTermDays} days to pay`);
    expect(hu[3].does).toContain(`${r1} és ${r2} nappal`);
    expect(hu[3].does).toContain(`${r.escalateDaysPastDue} nap után`);
    expect(en[3].does).toContain(`${r1} and ${r2} days after`);
    expect(en[3].does).toContain(`After ${r.escalateDaysPastDue} days`);
    expect(strings.hu.landing.alternatives.ours.cells[0]).toContain(`${n1}, ${n2} és ${n3} nap után`);
    expect(strings.en.landing.alternatives.ours.cells[2]).toContain(`${r1} and ${r2} days late, a collection proposal at ${r.escalateDaysPastDue}`);
    // Five approvals in a row, written as a word in the copy.
    expect(r.cleanApprovalsToPromote).toBe(5);
    expect(strings.hu.landing.how.columns[2].body).toContain('ötször egymás után');
    expect(strings.en.landing.how.columns[2].body).toContain('five approvals in a row');
  });

  it('says on the page that a reply is never marked won by the AI alone, as the demo does', () => {
    expect(strings.hu.landing.how.replies.body).toContain('„Rendben.”');
    expect(strings.hu.landing.how.replies.body).toContain('hozzád kerül');
    expect(strings.en.landing.how.replies.body).toContain('closes the quote by itself');
    expect(strings.en.landing.how.replies.body).toContain('you always confirm the yes');
  });

  it('lists the seven never-events, the last one that no quote is won without a staff approval', () => {
    expect(strings.hu.landing.how.never).toHaveLength(7);
    expect(strings.en.landing.how.never).toHaveLength(7);
    expect(strings.hu.landing.how.never[6]).toBe('Egy ajánlat sem lesz megnyert munkatársi jóváhagyás nélkül.');
    expect(strings.en.landing.how.never[6]).toBe('No quote is marked won without a staff member’s approval.');
  });

  it('keeps the provisional Getting started text in one group, ready to be replaced', () => {
    for (const lang of ['hu', 'en'] as const) {
      const t = strings[lang].landing.gettingStarted;
      expect(Object.keys(t), lang).toEqual(['heading', 'steps', 'contact']);
      expect(t.steps, lang).toHaveLength(3);
    }
  });
});
