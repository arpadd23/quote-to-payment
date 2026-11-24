import { yesterdaySentences } from '../briefing-sentences';
import { formatAmount, formatDate } from '../format';
import type { ApprovalLineRow, BriefingData, Category, Locale } from '../model';
import { fill, mono } from '../rich';
import { strings } from '../strings';
import { Action } from './Action';
import { InlineError } from './Proposals';
import { Dot, Num, Rich } from './text';

export interface BriefingPanelProps {
  locale: Locale;
  briefing: BriefingData;
  approvalLine: readonly ApprovalLineRow[];
  /** Clean approvals that earn a Category the offer to go alone (Rules.cleanApprovalsToPromote). */
  cleanApprovalsToPromote: number;
  onTakeBack: (category: Category) => void;
  busy?: boolean;
  /** Taking a Category back did not go through. */
  takeBackError?: { category: Category; message: string };
}

export function BriefingPanel(props: BriefingPanelProps) {
  const { locale, briefing } = props;
  const t = strings[locale.lang].briefing;
  const sentences = yesterdaySentences(briefing.yesterday, locale.lang);
  const { outstanding, overdue, waitingProposals } = briefing.atStartOfDay;
  const amount = (value: number) => <Num>{formatAmount(value, locale.lang)}</Num>;

  return (
    <div className="briefing">
      <h2 className="region__heading" id="briefing-heading">
        {t.heading}
      </h2>
      <p className="region__sub">
        <Rich parts={fill(t.morningOf, { date: mono(formatDate(locale.startDate, briefing.day, locale.lang)) })} />
      </p>

      <section className="briefing__part" aria-labelledby="briefing-yesterday">
        <h3 id="briefing-yesterday" className="part__heading">
          {t.yesterdayHeading}
        </h3>
        {sentences.length === 0 ? (
          <p className="briefing__quiet">{t.nothingYesterday}</p>
        ) : (
          <ul className="briefing__list">
            {sentences.map((parts, index) => (
              <li key={index}>
                <Rich parts={parts} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="briefing__part" aria-labelledby="briefing-outstanding">
        <h3 id="briefing-outstanding" className="part__heading">
          {t.outstandingHeading}
        </h3>
        <table className="figures">
          <caption className="figures__caption">{t.outstandingCaption}</caption>
          <thead className="vh">
            <tr>
              <th scope="col">{t.columnWhat}</th>
              <th scope="col">{t.columnAmount}</th>
            </tr>
          </thead>
          <tbody>
            {/* No status dot on the overdue row: its label says "overdue", and the money path above
                already marks overdue in amber; the dot only pushed the label off its column. */}
            {[
              { label: t.outstandingAll, tally: outstanding },
              { label: t.outstandingOverdue, tally: overdue },
            ].map(({ label, tally }) => (
              <tr key={label}>
                <th scope="row">
                  <span className="figures__label">{label}</span>
                  <span className="figures__sub">
                    <Rich parts={fill(strings[locale.lang].moneyPath.stations.invoicesOverdue.count(tally.count), { n: mono(String(tally.count)) })} />
                  </span>
                </th>
                <td className="figures__num">{amount(tally.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="briefing__waiting">
          {waitingProposals === 0 ? (
            t.noneWaitingAtStart
          ) : (
            <Rich parts={fill(t.waitingAtStart(waitingProposals), { n: mono(String(waitingProposals)) })} />
          )}
        </p>
      </section>

      <ApprovalLine
        locale={locale}
        rows={props.approvalLine}
        cleanApprovalsToPromote={props.cleanApprovalsToPromote}
        onTakeBack={props.onTakeBack}
        busy={props.busy ?? false}
        {...(props.takeBackError ? { error: props.takeBackError } : {})}
      />
    </div>
  );
}

export function ApprovalLine(props: {
  locale: Locale;
  rows: readonly ApprovalLineRow[];
  cleanApprovalsToPromote: number;
  onTakeBack: (category: Category) => void;
  busy: boolean;
  error?: { category: Category; message: string };
}) {
  const { locale, cleanApprovalsToPromote: of } = props;
  const t = strings[locale.lang].approvalLine;
  const categories = strings[locale.lang].categories;
  return (
    <section className="briefing__part" aria-labelledby="approval-line">
      <h3 id="approval-line" className="part__heading" tabIndex={-1}>
        {t.heading}
      </h3>
      <ul className="approval">
        {props.rows.map((row) => {
          const name = categories[row.category].title;
          return (
            <li key={row.category} className={`approval__row approval__row--${row.mode}`}>
              <span className="approval__name">{name}</span>
              <span className="approval__mode">
                <Dot tone={row.mode === 'alone' ? 'neutral' : 'open'} />
                {row.mode === 'alone' ? t.modeAlone : t.modeAsk}
              </span>
              {row.mode === 'alone' ? (
                <Action
                  className="btn btn--quiet btn--small approval__action"
                  onClick={() => props.onTakeBack(row.category)}
                  busy={props.busy}
                  label={t.takeBackLabel.replace('{category}', name)}
                >
                  {t.takeBack}
                </Action>
              ) : (
                <span className="approval__run">
                  <Rich parts={fill(t.run, { run: mono(`${row.cleanRun}/${of}`) })} />
                </span>
              )}
              {props.error?.category === row.category ? (
                <span className="approval__error">
                  <InlineError message={props.error.message} />
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="approval__legend">
        <Rich parts={fill(t.legend, { n: mono(String(of)) })} />
      </p>
    </section>
  );
}
