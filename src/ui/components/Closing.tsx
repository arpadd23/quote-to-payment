import { formatAmount, formatIsoDate, formatUsd } from '../format';
import type { ClosingSummaryData, Locale, ModelOutputSource, Tally } from '../model';
import { fill, mono } from '../rich';
import { strings } from '../strings';
import { Num, Rich, VisuallyHidden } from './text';

/** After the last Demo day: the three weeks in numbers, all from the Ledger. */
export function ClosingSummary({ locale, data }: { locale: Locale; data: ClosingSummaryData }) {
  const t = strings[locale.lang].closing;
  const rows: { label: string; value: number | Tally }[] = [
    { label: t.rows.quotesSent, value: data.quotesSent },
    { label: t.rows.quotesWon, value: data.quotesWon },
    { label: t.rows.quotesLost, value: data.quotesLost },
    { label: t.rows.quotesExpired, value: data.quotesExpired },
    { label: t.rows.nudgesSent, value: data.nudgesSent },
    { label: t.rows.invoicesIssued, value: data.invoicesIssued },
    { label: t.rows.remindersSent, value: data.remindersSent },
    { label: t.rows.paymentsReceived, value: data.paymentsReceived },
    { label: t.rows.outstandingNotDue, value: data.outstandingNotDue },
    { label: t.rows.outstandingOverdue, value: data.outstandingOverdue },
  ];
  return (
    <section className="closing" aria-labelledby="closing-heading" id="closing">
      <div className="wrap closing__inner">
        <div className="closing__text">
          <h2 id="closing-heading" className="region__heading">
            {t.heading}
          </h2>
          <p className="closing__intro">{t.intro}</p>
          <p className="closing__hint">{t.restartHint}</p>
        </div>
        <table className="figures figures--closing">
          <thead>
            <tr>
              <th scope="col">
                <VisuallyHidden>{t.columnWhat}</VisuallyHidden>
              </th>
              <th scope="col" className="figures__num">
                {t.columnCount}
              </th>
              <th scope="col" className="figures__num">
                {t.columnAmount}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ label, value }) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td className="figures__num">
                  <Num>{typeof value === 'number' ? value : value.count}</Num>
                </td>
                <td className="figures__num">
                  {typeof value === 'number' ? (
                    <span className="figures__none" aria-hidden="true" />
                  ) : (
                    <Num>{formatAmount(value.amount, locale.lang)}</Num>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export interface FooterProps {
  /** Only the language: the footer prints no Demo day. */
  locale: Pick<Locale, 'lang'>;
  source: ModelOutputSource;
  portfolioUrl: string;
  /** Absent until the repo is public. */
  repoUrl?: string;
}

export function Footer({ locale, source, portfolioUrl, repoUrl }: FooterProps) {
  const t = strings[locale.lang].footer;
  const sourceText =
    source.kind === 'recorded'
      ? fill(t.sourceRecorded, {
          date: mono(formatIsoDate(source.recordedOn, locale.lang)),
          model: source.model,
          cost: source.costUsd === null ? t.costUnknown : mono(formatUsd(source.costUsd, locale.lang)),
        })
      : fill(t.sourceCastLabels, {});
  return (
    <footer className="footer">
      <div className="wrap">
        <h2 className="footer__heading">{t.heading}</h2>
        <div className="footer__columns">
          <div>
            <h3 id="footer-model" className="part__heading">
              {t.modelHeading}
            </h3>
            <p>{t.model}</p>
          </div>
          <div>
            <h3 id="footer-code" className="part__heading">
              {t.codeHeading}
            </h3>
            <p>{t.code}</p>
          </div>
          <div>
            <h3 id="footer-source" className="part__heading">
              {t.sourceHeading}
            </h3>
            <p>
              <Rich parts={sourceText} />
            </p>
          </div>
        </div>
        <div className="footer__base">
          <p className="footer__privacy">{t.privacy}</p>
          <ul className="footer__links">
            {repoUrl ? (
              <li>
                <a href={repoUrl}>{t.repoLink}</a>
              </li>
            ) : null}
            <li>
              <a href={portfolioUrl}>{t.portfolioLink}</a>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
