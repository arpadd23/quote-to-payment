// The sections around the demo (docs/landing-copy.md): what the page is, why it matters and
// how it compares, before and after the demo itself. Static content: every word from
// strings.ts, nothing computed. Rendered the same at build time (the static HTML a visitor
// without JavaScript reads) and in the running page.

import type { ReactNode } from 'react';
import { ALTERNATIVES_DOC, FIGURE_SOURCES, TOP_ID, type LandingTarget } from '../landing';
import type { Language } from '../model';
import { strings, type ComparisonRow } from '../strings';
import { Dot, type DotTone } from './text';

/** A section of the page: its id is the navigation's target, its heading takes focus on arrival. */
function Section(props: { id: LandingTarget; heading: string; className?: string; children?: ReactNode; after?: ReactNode }) {
  const headingId = `${props.id}-heading`;
  return (
    <section id={props.id} className={`landing landing--${props.id} ${props.className ?? ''}`.trim()} aria-labelledby={headingId}>
      <div className="wrap landing__inner">
        <h2 id={headingId} className="landing__heading" tabIndex={-1} data-section-heading="true">
          {props.heading}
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
        <p className="hero__eyebrow">{t.eyebrow}</p>
        <h1 id="top-heading" className="hero__title" tabIndex={-1} data-section-heading="true">
          {t.title}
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

function TitledList({ items, className }: { items: readonly { title: string; body: string }[]; className: string }) {
  return (
    <ul className={`points ${className}`}>
      {items.map((item) => (
        <li key={item.title} className="point">
          <h3 className="point__title">{item.title}</h3>
          <p className="point__body">{item.body}</p>
        </li>
      ))}
    </ul>
  );
}

export function ProblemSection({ lang }: { lang: Language }) {
  const t = strings[lang].landing.problem;
  return (
    <Section id="problem" heading={t.heading}>
      <TitledList items={t.cards} className="points--three" />
      <ul className="stats">
        {t.figures.map((figure, index) => (
          <li key={figure.source} className="stat">
            <p className="stat__value num">{figure.value}</p>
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

/** The money path's stations, with the dot each one has at the top of the demo. */
const STATION_TONES: readonly DotTone[] = ['open', 'neutral', 'neutral', 'amber', 'paid'];

export function SolutionSection({ lang }: { lang: Language }) {
  const t = strings[lang].landing.solution;
  return (
    <Section id="solution" heading={t.heading}>
      <p className="landing__lead">{t.lead}</p>
      <ol className="route">
        {t.steps.map((step, index) => (
          <li key={step.station} className="route__stop">
            <span className="route__mark">
              <Dot tone={STATION_TONES[index] ?? 'neutral'} />
            </span>
            <p className="route__station">{step.station}</p>
            <p className="route__does">{step.does}</p>
          </li>
        ))}
      </ol>
      <p className="landing__closing">{t.closing}</p>
    </Section>
  );
}

export function HowSection({ lang }: { lang: Language }) {
  const t = strings[lang].landing.how;
  return (
    <Section id="how-it-works" heading={t.heading}>
      <TitledList items={t.columns} className="points--three" />
      <div className="replies">
        <h3 className="point__title">{t.replies.title}</h3>
        <p className="point__body">{t.replies.body}</p>
      </div>
      <div className="never">
        <h3 className="never__heading">{t.neverHeading}</h3>
        <ul className="never__list">
          {t.never.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="landing__small">{t.tests}</p>
      </div>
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
            <strong className="hints__day">{hint.day}</strong> {hint.text}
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

export function WhyUsSection({ lang }: { lang: Language }) {
  const t = strings[lang].landing.whyUs;
  return (
    <Section id="why-us" heading={t.heading}>
      <TitledList items={t.cards} className="points--two" />
      <p className="landing__more">
        <a href="#demo">{t.demoLink}</a>
      </p>
    </Section>
  );
}

/** PENDING the Owner's offer: provisional steps and a contact button to the portfolio. */
export function GettingStartedSection({ lang, contactUrl }: { lang: Language; contactUrl: string }) {
  const t = strings[lang].landing.gettingStarted;
  return (
    <Section id="getting-started" heading={t.heading}>
      <ol className="steps">
        {t.steps.map((step) => (
          <li key={step} className="steps__item">
            {step}
          </li>
        ))}
      </ol>
      <p className="steps__contact">
        <a className="btn btn--primary" href={contactUrl}>
          {t.contact}
        </a>
      </p>
    </Section>
  );
}
