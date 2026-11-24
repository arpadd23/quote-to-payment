import { useId, useState, type CSSProperties } from 'react';
import { formatDate, formatDayLabel } from '../format';
import { ledgerSentence } from '../ledger-sentences';
import { ALL_QUOTES, filterLedger, groupByDay } from '../ledger-view';
import type { LedgerItem, Locale, QuoteRef } from '../model';
import { strings } from '../strings';
import { isRepeatClick } from './Action';
import { MessageBox } from './MessageBox';
import { fill, mono } from '../rich';
import { Num, Rich } from './text';

/** Days shown at first when following every Quote; the rest open on request. */
const RECENT_DAYS = 3;

export interface LedgerPanelProps {
  locale: Locale;
  items: readonly LedgerItem[];
  /** The Quotes the filter offers, in the order to list them. */
  quotes: readonly QuoteRef[];
  /** `all`, or the id of the one Quote to follow. */
  filter: string;
  onFilterChange: (filter: string) => void;
}

/** The Ledger as a timeline: newest day first, one sentence per Entry, sent messages open in place. */
export function LedgerPanel(props: LedgerPanelProps) {
  const { locale } = props;
  const t = strings[locale.lang].ledger;
  const selectId = useId();
  const [expanded, setExpanded] = useState(false);
  const allDays = groupByDay(filterLedger(props.items, props.filter));
  // One Quote's story is short and shown whole; the whole Ledger starts with the latest days.
  const limited = props.filter === ALL_QUOTES && allDays.length > RECENT_DAYS;
  const days = limited && !expanded ? allDays.slice(0, RECENT_DAYS) : allDays;
  const hiddenDays = allDays.length - RECENT_DAYS;
  let order = 0;

  return (
    <div className="ledger">
      <h2 className="region__heading" id="ledger-heading">
        {t.heading}
      </h2>
      <p className="region__sub">{t.intro}</p>
      <div className="ledger__filter">
        <label htmlFor={selectId}>{t.filterLabel}</label>
        <select
          id={selectId}
          className="select"
          value={props.filter}
          onChange={(event) => props.onFilterChange(event.target.value)}
        >
          <option value={ALL_QUOTES}>{t.filterAll}</option>
          {props.quotes.map((quote) => (
            <option key={quote.id} value={quote.id}>
              {`${quote.id} – ${quote.customer}`}
            </option>
          ))}
        </select>
      </div>
      {days.length === 0 ? (
        <p className="empty empty--quiet">{props.filter === ALL_QUOTES ? t.empty : t.emptyFiltered}</p>
      ) : (
        days.map(({ day, items }) => (
          <section key={day} className="ledger__day">
            <h3 className="ledger__day-heading">
              <Num>
                {day >= 0 ? <span className="ledger__day-number">{formatDayLabel(day, locale.lang)}</span> : null}
                <span className="ledger__date">{formatDate(locale.startDate, day, locale.lang)}</span>
              </Num>
              {day < 0 ? <span className="ledger__before">{t.beforeDemo}</span> : null}
            </h3>
            <ul className="ledger__entries">
              {items.map((item) => {
                const isNew = item.isNew === true;
                const style = isNew ? ({ '--i': order++ } as CSSProperties) : undefined;
                return (
                  <li
                    key={item.seq}
                    className={`entry entry--${item.type}${isNew ? ' is-new' : ''}`}
                    style={style}
                  >
                    <p className="entry__sentence">
                      <Rich parts={ledgerSentence(item, locale)} />
                    </p>
                    {item.type === 'nudge-sent' || item.type === 'reminder-sent' ? (
                      <details className="entry__message">
                        <summary>{t.openMessage}</summary>
                        <MessageBox locale={locale} message={item.message} label={t.openMessage} />
                      </details>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      {limited ? (
        <button
          type="button"
          className="btn btn--quiet btn--small ledger__more"
          aria-expanded={expanded}
          onClick={(event) => {
            if (!isRepeatClick(event)) setExpanded((open) => !open);
          }}
        >
          {/* One span: inside a flex button each loose text run would lose its edge spaces. */}
          <span>{expanded ? t.showRecent : <Rich parts={fill(t.showEarlier(hiddenDays), { n: mono(String(hiddenDays)) })} />}</span>
        </button>
      ) : null}
    </div>
  );
}
