import { useEffect, useRef, useState, type RefObject } from 'react';
import { formatAmount } from '../format';
import type { Locale, MoneyPathData } from '../model';
import { fill, mono } from '../rich';
import { strings } from '../strings';
import { Dot, Num, Rich, type DotTone } from './text';

export interface MoneyPathProps {
  locale: Locale;
  data: MoneyPathData;
}

type StationKey = keyof MoneyPathData;

const STATIONS: { key: StationKey; tone: DotTone }[] = [
  { key: 'openQuotes', tone: 'open' },
  { key: 'jobsInProgress', tone: 'neutral' },
  { key: 'invoicesNotDue', tone: 'neutral' },
  { key: 'invoicesOverdue', tone: 'amber' },
  { key: 'paid', tone: 'paid' },
];

/** The picture of the product: money travelling from a sent quote to a payment, left to right. */
export function MoneyPath({ locale, data }: MoneyPathProps) {
  const t = strings[locale.lang].moneyPath;
  const scroller = useRef<HTMLDivElement>(null);
  const scrollable = useIsScrollable(scroller);
  return (
    <section className="money" aria-labelledby="money-heading">
      <div className="wrap">
        <div className="money__head">
          <h2 id="money-heading" className="money__heading">
            {t.heading}
          </h2>
          <p className="money__caption">{t.caption}</p>
        </div>
        <div
          ref={scroller}
          className="money__scroll"
          {...(scrollable ? { tabIndex: 0, role: 'region', 'aria-label': t.scrollRegion } : {})}
        >
          <ol className="money__path">
            {STATIONS.map(({ key, tone }) => {
              const station = t.stations[key];
              const tally = data[key];
              return (
                <li key={key} className={`station station--${key}`}>
                  <span className="station__mark">
                    <Dot tone={tone} />
                  </span>
                  <span className="station__label">{station.label}</span>
                  <span className="station__amount">
                    <Num>{formatAmount(tally.amount, locale.lang)}</Num>
                  </span>
                  <span className="station__count">
                    <Rich parts={fill(station.count(tally.count), { n: mono(String(tally.count)) })} />
                  </span>
                  <span className="station__note">{station.note}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}

/** True while the element's content is wider than the element, so it scrolls sideways. */
function useIsScrollable(ref: RefObject<HTMLElement | null>): boolean {
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const measure = () => setScrollable(element.scrollWidth > element.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return scrollable;
}
