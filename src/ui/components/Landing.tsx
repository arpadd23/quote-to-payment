// The sections around the demo (docs/landing-copy.md): what the page is, why it matters and
// how it compares, before and after the demo itself. Static content: every word from
// strings.ts, nothing computed. Rendered the same at build time (the static HTML a visitor
// without JavaScript reads) and in the running page.

import { Fragment, type ReactNode } from 'react';
import { ALTERNATIVES_DOC, FIGURE_SOURCES, headingPhrases, TOP_ID, type LandingTarget } from '../landing';
import type { Language } from '../model';
import { monoNumbers } from '../rich';
import { strings, type Actor, type ComparisonRow, type LandingColumn } from '../strings';
import { Rich } from './text';

/**
 * A display heading's words, set for line breaking (headingPhrases): a heading of two sentences
 * as two phrases that each keep together while they fit, so the line breaks between them.
 */
function HeadingText({ text }: { text: string }) {
  const phrases = headingPhrases(text);
  if (phrases.length === 1) return phrases[0];
  return phrases.map((phrase, index) => (
    <Fragment key={phrase}>
      {index > 0 ? ' ' : null}
      <span className="phrase">{phrase}</span>
    </Fragment>
  ));
}

/** A section of the page: its id is the navigation's target, its heading takes focus on arrival. */
function Section(props: { id: LandingTarget; heading: string; className?: string; children?: ReactNode; after?: ReactNode }) {
  const headingId = `${props.id}-heading`;
  return (
    <section id={props.id} className={`landing landing--${props.id} ${props.className ?? ''}`.trim()} aria-labelledby={headingId}>
      <div className="wrap landing__inner">
        <h2 id={headingId} className="landing__heading" tabIndex={-1} data-section-heading="true">
          <HeadingText text={props.heading} />
        </h2>
        {props.children}
      </div>
      {props.after}
    </section>
  );
}

export function Hero({ lang }: { lang: Language }) {
  const t = strings[lang].landing.hero;
  return (
    <section id={TOP_ID} className="hero" aria-labelledby="top-heading">
      <div className="wrap hero__inner">
        <h1 id="top-heading" className="hero__title" tabIndex={-1} data-section-heading="true">
          <HeadingText text={t.title} />
        </h1>
        <p className="hero__lead">{t.lead}</p>
        <div className="hero__actions">
          <a className="btn btn--primary" href="#demo">
            {t.primary}
          </a>
          <a className="hero__secondary" href="#how-it-works">
            {t.secondary}
          </a>
        </div>
        <p className="hero__note">{t.note}</p>
      </div>
    </section>
  );
}

/**
 * The column row (design/DESIGN_SYSTEM.md): parallel points split by hairlines, each a title, a
 * body and a meta line that says where the visitor meets it in the demo, a Demo day in mono.
 * Three columns side by side from 768px; four go two by two from 768px and across from 1024px.
 */
function ColumnRow({ columns }: { columns: readonly LandingColumn[] }) {
  return (
    <ul className={columns.length === 4 ? 'cols cols--four' : 'cols'}>
      {columns.map((column) => (
        <li key={column.title} className="col">
          <h3 className="col__title">{column.title}</h3>
          <p className="col__body">{column.body}</p>
          <p className="col__meta">
            <Rich parts={monoNumbers(column.meta)} />
          </p>
        </li>
      ))}
    </ul>
  );
}

/**
 * A survey figure, in mono like the other large numbers. Its decimal separator is set apart:
 * in a monospaced face a comma takes a whole digit's cell and opens a gap inside the number.
 */
function FigureValue({ value }: { value: string }) {
  const match = /^([0-9]+)([,.])(.+)$/.exec(value);
  if (!match) return value;
  return (
    <>
      {match[1]}
      <span className="stat__sep">{match[2]}</span>
      {match[3]}
    </>
  );
}

export function ProblemSection({ lang }: { lang: Language }) {
  const t = strings[lang].landing.problem;
  return (
    <Section id="problem" heading={t.heading}>
      <ColumnRow columns={t.columns} />
      <ul className="stats">
        {t.figures.map((figure, index) => (
          <li key={figure.source} className="stat">
            <p className="stat__value num">
              <FigureValue value={figure.value} />
            </p>
            <p className="stat__caption">{figure.caption}</p>
            <p className="stat__source">
              <a href={FIGURE_SOURCES[index]} rel="noreferrer">
                {figure.source}
              </a>
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The actors in lane order: the program, the AI, you. */
const ACTORS: readonly Actor[] = ['code', 'ai', 'you'];

/**
 * Who does what at each station of the money path (design/DESIGN_SYSTEM.md, flow diagram
 * option A). The content is an ordered list of the stations, each naming the actor in every
 * node; from 1280px the stylesheet lays the nodes out in three lanes and hides the per-node
 * actor from view (the lane names it), keeping it for screen readers. The connectors and the
 * lane names are decoration, hidden from screen readers.
 */
function FlowDiagram({ lang }: { lang: Language }) {
  const t = strings[lang].landing.how;
  // The money path ends where the money arrived: the last station is the paid one.
  const paid = t.stations.at(-1);
  return (
    <>
      <div className="flow">
        <ol className="flow__stations">
          {t.stations.map((station) => (
            <li key={station.name} className={station === paid ? 'flow__stop flow__stop--paid' : 'flow__stop'}>
              <div className="flow__head">
                <h3 className="flow__name">{station.name}</h3>
                {station === paid ? null : <span className="flow__link" aria-hidden="true" />}
              </div>
              <ul className="flow__acts">
                {ACTORS.map((actor) => {
                  const what = station.acts[actor];
                  return what === undefined ? null : (
                    <li key={actor} className={`flow__act flow__act--${actor}`}>
                      <span className="flow__who">{t.lanes[actor]}</span> <span className="flow__what">{what}</span>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
        {ACTORS.map((actor) => (
          <p key={actor} className={`flow__lane flow__lane--${actor}`} aria-hidden="true">
            {t.lanes[actor]}
          </p>
        ))}
      </div>
      <ul className="flow__legend">
        {ACTORS.map((actor) => (
          <li key={actor} className={`flow__key flow__key--${actor}`}>
            <span className={`flow__swatch flow__swatch--${actor}`} aria-hidden="true" />
            <span>
              <span className="flow__key-who">{`${t.lanes[actor]}:`}</span> {t.legend[actor]}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function HowSection({ lang }: { lang: Language }) {
  const t = strings[lang].landing.how;
  return (
    <Section id="how-it-works" heading={t.heading}>
      <p className="landing__lead">{t.lead}</p>
      <FlowDiagram lang={lang} />
      <div className="never">
        <h3 className="never__heading">{t.neverHeading}</h3>
        <p className="never__note">{t.neverNote}</p>
        <ul className="never__list">
          {t.never.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

/**
 * Proof instead of testimonials: three Replies from the demo, each a demo case (the customer's
 * words, what the system did, the Demo day), and one link under them to the demo. The words are
 * the customer's, so they are a blockquote; the meta line captions the case as demo data.
 */
export function ExamplesSection({ lang }: { lang: Language }) {
  const t = strings[lang].landing.examples;
  return (
    <Section id="examples" heading={t.heading}>
      <p className="landing__lead">{t.lead}</p>
      <ul className="cases">
        {t.cases.map((item) => (
          <li key={item.meta} className="case">
            <figure className="case__figure">
              <blockquote className="case__quote">
                <p>{item.quote}</p>
              </blockquote>
              <p className="case__label">{t.label}</p>
              <p className="case__did">{item.did}</p>
              <figcaption className="case__meta">
                <Rich parts={monoNumbers(item.meta)} />
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <p className="landing__more">
        <a href="#demo">{t.demoLink}</a>
      </p>
    </Section>
  );
}

/** The demo's section: a short orientation, then the demo itself, full width. */
export function DemoSection({ lang, children }: { lang: Language; children: ReactNode }) {
  const t = strings[lang].landing.demo;
  return (
    <Section id="demo" heading={t.heading} after={<div className="demo-slot">{children}</div>}>
      <p className="landing__lead">{t.lead}</p>
      <ul className="hints">
        {t.hints.map((hint) => (
          <li key={hint.day}>
            {/* Only the digits in mono, like the meta lines: the period and the word stay in the sans. */}
            <strong className="hints__day">
              <Rich parts={monoNumbers(hint.day)} />
            </strong>{' '}
            {hint.text}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * Five alternatives and this system, five columns each. A real table where there is room; the
 * same rows as cards, each cell beside its column's name, where there is not (the stylesheet
 * shows one or the other by the width the table has).
 */
export function ComparisonTable({ lang }: { lang: Language }) {
  const t = strings[lang].landing.alternatives;
  const rows: { row: ComparisonRow; ours: boolean }[] = [...t.rows.map((row) => ({ row, ours: false })), { row: t.ours, ours: true }];
  return (
    <div className="compare">
      <table className="compare__table">
        <caption className="vh">{t.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.optionColumn}</th>
            {t.columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ row, ours }) => (
            <tr key={row.name} className={ours ? 'compare__row compare__row--ours' : 'compare__row'}>
              <th scope="row">
                <span className="compare__name">{row.name}</span>
                <span className="compare__kind">{row.kind}</span>
              </th>
              {row.cells.map((cell, index) => (
                <td key={t.columns[index]}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="compare__cards">
        {rows.map(({ row, ours }) => (
          <li key={row.name} className={ours ? 'compare__card compare__card--ours' : 'compare__card'}>
            <h3 className="compare__name">{row.name}</h3>
            <p className="compare__kind">{row.kind}</p>
            <dl className="compare__cells">
              {row.cells.map((cell, index) => (
                <div key={t.columns[index]}>
                  <dt>{t.columns[index]}</dt>
                  <dd>{cell}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AlternativesSection({ lang, repoUrl }: { lang: Language; repoUrl?: string }) {
  const t = strings[lang].landing.alternatives;
  const [before = '', after = ''] = t.sources.split('{docs}');
  return (
    <Section id="alternatives" heading={t.heading}>
      <p className="landing__lead">{t.lead}</p>
      <ComparisonTable lang={lang} />
      <p className="landing__small">
        {before}
        {repoUrl ? <a href={`${repoUrl}/${ALTERNATIVES_DOC}`}>{t.sourcesDocs}</a> : t.sourcesDocs}
        {after}
      </p>
      <p className="landing__honest">{t.honest}</p>
    </Section>
  );
}

/** Four reasons to choose this, each one the visitor can check in the demo. */
export function WhyUsSection({ lang }: { lang: Language }) {
  const t = strings[lang].landing.whyUs;
  return (
    <Section id="why-us" heading={t.heading}>
      <ColumnRow columns={t.columns} />
    </Section>
  );
}

/** The contact block: the one next step after the demo, a sentence and a button to the portfolio site. */
export function ContactSection({ lang, portfolioUrl }: { lang: Language; portfolioUrl: string }) {
  const t = strings[lang].landing.contact;
  return (
    <Section id="contact" heading={t.heading}>
      <p className="contact__text">{t.sentence}</p>
      <p className="contact__action">
        <a className="btn btn--primary" href={portfolioUrl}>
          {t.button}
        </a>
      </p>
    </Section>
  );
}
