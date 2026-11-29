// Every component in every state, from fixtures. Not linked from the demo, and served only by
// the dev server (`npm run dev`); the build leaves it out. The showcase's own labels are
// English tooling text; the components inside speak the chosen language.

import { StrictMode, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BriefingPanel } from './components/BriefingPanel';
import { ClosingSummary, Footer } from './components/Closing';
import { Header } from './components/Header';
import {
  AlternativesSection,
  ComparisonTable,
  ContactSection,
  DemoSection,
  ExamplesSection,
  Hero,
  HowSection,
  ProblemSection,
  WhyUsSection,
} from './components/Landing';
import { BackToTop, SiteHeader } from './components/SiteNav';
import { LedgerPanel } from './components/LedgerPanel';
import { MessageBox } from './components/MessageBox';
import { MoneyPath } from './components/MoneyPath';
import { ProposalCard, ProposalList, type ProposalItem } from './components/Proposals';
import {
  approvalLineDay3,
  briefingDay3,
  briefingQuiet,
  CLEAN_APPROVALS_TO_PROMOTE,
  closingSummary,
  COMPANY,
  ledgerDays0to3,
  ledgerOtherTypes,
  ledgerQuotes,
  localeFor,
  moneyPathDay3,
  moneyPathEmpty,
  PORTFOLIO_URL,
  proposalsDay3,
  showcaseProposals,
  sourceCastLabels,
  sourceRecordedSample,
  VAT_PERCENT,
} from './fixtures';
import { ALL_QUOTES } from './ledger-view';
import type { Language, Verdict } from './model';
import { applyTheme, browserStorage, readTheme, saveTheme, type Theme } from './preferences';
import './styles/index.css';
import './styles/showcase.css';

const inert = () => undefined;

function Showcase() {
  const [lang, setLang] = useState<Language>('hu');
  const [theme, setTheme] = useState<Theme>(() => readTheme(browserStorage()));
  const [filter, setFilter] = useState(ALL_QUOTES);
  const [replay, setReplay] = useState(0);
  const [lastDecision, setLastDecision] = useState('none yet');
  const record = (proposalId: string, verdict: Verdict) => setLastDecision(`${proposalId} ${JSON.stringify(verdict)}`);
  const locale = localeFor(lang);
  const cards = showcaseProposals(lang);
  const standalone = cards['sendStandard']!.data;
  const changeTheme = (next: Theme) => {
    setTheme(next);
    applyTheme(next);
    saveTheme(browserStorage(), next);
  };
  const changeLang = (next: Language) => {
    setLang(next);
    document.documentElement.lang = next;
  };
  const headerBase = {
    locale,
    companyName: COMPANY,
    onNextDay: inert,
    onRestart: inert,
    onTogglePlay: inert,
  };
  const card = (item: ProposalItem) => (
    <ProposalCard
      locale={locale}
      item={item}
      vatPercent={VAT_PERCENT}
      cleanApprovalsToPromote={CLEAN_APPROVALS_TO_PROMOTE}
      busy={false}
      onDecide={record}
      onAgreedNetChange={inert}
    />
  );

  return (
    <div className="showcase">
      <div className="showcase__bar">
        <p className="showcase__title">Component showcase</p>
        <p className="showcase__last">
          Last Decision: <output className="num" id="last-decision">{lastDecision}</output>
        </p>
        <div className="showcase__controls">
          <fieldset>
            <legend>Language</legend>
            {(['hu', 'en'] as const).map((value) => (
              <label key={value}>
                <input type="radio" name="lang" checked={lang === value} onChange={() => changeLang(value)} />
                {value === 'hu' ? 'Magyar' : 'English'}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Theme</legend>
            {(['dark', 'light'] as const).map((value) => (
              <label key={value}>
                <input type="radio" name="theme" checked={theme === value} onChange={() => changeTheme(value)} />
                {value === 'dark' ? 'Dark' : 'Light'}
              </label>
            ))}
          </fieldset>
        </div>
      </div>

      <Block title="Buttons and controls" note="Rest, hover, pressed, keyboard focus, disabled. Hover and focus are forced with classes here.">
        <div className="showcase__row">
          <button type="button" className="btn btn--primary">Következő nap</button>
          <button type="button" className="btn btn--primary is-hover">Hover</button>
          <button type="button" className="btn btn--primary is-active">Pressed</button>
          <button type="button" className="btn btn--primary is-focus">Focus</button>
          <button type="button" className="btn btn--primary" disabled>Disabled</button>
        </div>
        <div className="showcase__row">
          <button type="button" className="btn btn--quiet">Újrakezdés</button>
          <button type="button" className="btn btn--quiet is-hover">Hover</button>
          <button type="button" className="btn btn--quiet is-active">Pressed</button>
          <button type="button" className="btn btn--quiet is-focus">Focus</button>
          <button type="button" className="btn btn--quiet" disabled>Disabled</button>
          <button type="button" className="btn btn--quiet btn--small">Visszaveszem</button>
        </div>
        <div className="showcase__row">
          <input className="input" type="text" defaultValue="Szöveg" aria-label="Input at rest" />
          <input className="input is-focus" type="text" defaultValue="Fókusz" aria-label="Input with focus" />
          <select className="select" aria-label="Select" defaultValue="a">
            <option value="a">Minden árajánlat</option>
          </select>
          <a href="#top" className="is-hover-link">Link</a>
        </div>
      </Block>

      <Block title="Page navigation bar" note="Above the first section (nothing current); reading the alternatives; without the theme switch, as a visitor without JavaScript sees it (the page's head hides it).">
        <SiteHeader lang={lang} active={null} languageHref={{ hu: '#', en: '#' }} theme={{ value: theme, onChange: changeTheme }} />
        <SiteHeader lang={lang} active="alternatives" languageHref={{ hu: '#', en: '#' }} theme={{ value: theme, onChange: changeTheme }} />
        <SiteHeader lang={lang} active="demo" languageHref={{ hu: '#', en: '#' }} />
      </Block>

      <Block title="Back to top" note="Shown after about one screen of scroll, fixed in the bottom corner; here in place. Hidden (not in the tab order) on the first screen.">
        <div className="showcase__row">
          <BackToTop lang={lang} shown />
        </div>
      </Block>

      <Block title="Hero">
        <Hero lang={lang} />
      </Block>

      <Block title="The problem" note="A column row: three columns split by hairlines (stacked below 768px), each with its demo day; then two survey figures, a row of two of their own from 768px, each linked to its source.">
        <ProblemSection lang={lang} />
      </Block>

      <Block title="How it works" note="The flow diagram: three lanes across the money path's five stations from 1280px, one vertical list at the full content width below, every node naming its actor; then the never list.">
        <HowSection lang={lang} />
      </Block>

      <Block title="Examples" note="Three demo cases: the customer's words in a blockquote, what the system did, the Demo day in mono. From 1024px the first case spans the row, its words in the left two thirds; the other two share the next row. One link under the cases.">
        <ExamplesSection lang={lang} />
      </Block>

      <Block title="The demo's section" note="Heading, lead and day hints; the demo itself goes where the placeholder is.">
        <DemoSection lang={lang}>
          <p className="wrap showcase__note">(the demo)</p>
        </DemoSection>
      </Block>

      <Block title="Alternatives" note="The table where the comparison has room; the same rows as cards in a narrow frame. This system's row is marked by name, rule and panel.">
        <AlternativesSection lang={lang} />
        <div className="showcase__grid">
          <Frame width={360}>
            <ComparisonTable lang={lang} />
          </Frame>
          <Frame width={720}>
            <ComparisonTable lang={lang} />
          </Frame>
        </div>
      </Block>

      <Block title="Why this" note="A column row of four: two by two from 768px, four across from 1024px, stacked below; each meta line names where to check it in the demo.">
        <WhyUsSection lang={lang} />
      </Block>

      <Block title="Contact" note="A heading, one sentence and the primary button to the portfolio site. Nothing else.">
        <ContactSection lang={lang} portfolioUrl={PORTFOLIO_URL} />
      </Block>

      <Block title="Header" note="Day 0 with the intro sentence; day 3; playing by itself; busy; after day 21.">
        <Header {...headerBase} day={0} finished={false} playing={false} showIntro />
        <Header {...headerBase} day={3} finished={false} playing={false} showIntro={false} />
        <Header {...headerBase} day={9} finished={false} playing showIntro={false} />
        <Header {...headerBase} day={4} finished={false} playing={false} showIntro={false} busy />
        <Header {...headerBase} day={21} finished playing={false} showIntro={false} />
      </Block>

      <Block title="Money path" note="Day 3, and an empty Ledger.">
        <MoneyPath locale={locale} data={moneyPathDay3} />
        <MoneyPath locale={locale} data={moneyPathEmpty} />
      </Block>

      <Block title="Morning briefing" note="Day 3 with one Category going alone; a quiet day 0 with every Category asking.">
        <div className="showcase__grid">
          <Frame width={360}>
            <BriefingPanel
              locale={locale}
              briefing={briefingDay3}
              approvalLine={approvalLineDay3}
              cleanApprovalsToPromote={CLEAN_APPROVALS_TO_PROMOTE}
              onTakeBack={inert}
            />
          </Frame>
          <Frame width={360}>
            <BriefingPanel
              locale={locale}
              briefing={briefingQuiet}
              approvalLine={approvalLineDay3.map((row) => ({ ...row, mode: 'ask', cleanRun: 0 }))}
              cleanApprovalsToPromote={CLEAN_APPROVALS_TO_PROMOTE}
              onTakeBack={inert}
            />
          </Frame>
        </div>
      </Block>

      <Block title="Proposal: message to send">
        <Case label="Nudge written by the model">{card(cards['sendModel']!)}</Case>
        <Case label="Reminder written by the model, four slots">{card(cards['sendReminder']!)}</Case>
        <Case label="Standard text because the model gave none; sending failed">{card(cards['sendStandard']!)}</Case>
        <Case label="Standard text because the model’s text was rejected">{card(cards['sendRejected']!)}</Case>
        <Case label="Edit state: slots are fixed tokens">{card(cards['sendEditing']!)}</Case>
        <Case label="Edit refused by the Number guard">{card(cards['sendRefused']!)}</Case>
      </Block>

      <Block title="Proposal: reply that needs you">
        <Case label="Question">{card(cards['replyQuestion']!)}</Case>
        <Case label="Counter-offer with an agreed net Amount typed in">{card(cards['replyCounter']!)}</Case>
        <Case label="Agreed net Amount that is not a whole forint (leave the field to see the error)">
          {card(cards['replyInvalid']!)}
        </Case>
        <Case label="Acceptance waiting for the Approver to confirm (ADR 0004)">{card(cards['replyAccept']!)}</Case>
        <Case label="Refusal waiting for the Approver to confirm (ADR 0005)">{card(cards['replyDecline']!)}</Case>
        <Case label="Text that tried to instruct the system">{card(cards['replyHostile']!)}</Case>
        <Case label="Reply about a Quote that has expired">{card(cards['replyExpired']!)}</Case>
        <Case label="Reply about a Quote that is already won">{card(cards['replyWon']!)}</Case>
      </Block>

      <Block title="Proposal: escalate, overpayment, promote">
        <Case label="Overdue invoice to escalate">{card(cards['escalate']!)}</Case>
        <Case label="Overpayment">{card(cards['overpayment']!)}</Case>
        <Case label="Let a Category go alone">{card(cards['promote']!)}</Case>
      </Block>

      <Block title="Proposal list" note="The day-3 list with the new Proposals arriving (replay to see the motion), and the two empty states.">
        <button type="button" className="btn btn--quiet btn--small" onClick={() => setReplay((n) => n + 1)}>
          Replay the arrival
        </button>
        <Frame width={640}>
          <ProposalList
            key={replay}
            locale={locale}
            items={proposalsDay3(lang)}
            vatPercent={VAT_PERCENT}
            cleanApprovalsToPromote={CLEAN_APPROVALS_TO_PROMOTE}
            onDecide={inert}
            onAgreedNetChange={inert}
            onNextDay={inert}
          />
        </Frame>
        <div className="showcase__grid">
          <Frame width={480}>
            <ProposalList
              locale={locale}
              items={[]}
              vatPercent={VAT_PERCENT}
              cleanApprovalsToPromote={CLEAN_APPROVALS_TO_PROMOTE}
              onDecide={inert}
              onAgreedNetChange={inert}
              onNextDay={inert}
            />
          </Frame>
          <Frame width={480}>
            <ProposalList
              locale={locale}
              items={[]}
              finished
              vatPercent={VAT_PERCENT}
              cleanApprovalsToPromote={CLEAN_APPROVALS_TO_PROMOTE}
              onDecide={inert}
              onAgreedNetChange={inert}
              onNextDay={inert}
            />
          </Frame>
        </div>
      </Block>

      <Block title="Ledger" note="Days 0 to 3 with the filter; every other Entry type; one Quote followed; a Quote with nothing yet.">
        <div className="showcase__grid">
          <Frame width={420}>
            <LedgerPanel
              key={`a${replay}`}
              locale={locale}
              items={ledgerDays0to3(lang)}
              quotes={ledgerQuotes()}
              filter={filter}
              onFilterChange={setFilter}
            />
          </Frame>
          <Frame width={420}>
            <LedgerPanel
              locale={locale}
              items={ledgerOtherTypes(lang)}
              quotes={ledgerQuotes()}
              filter={ALL_QUOTES}
              onFilterChange={inert}
            />
          </Frame>
          <Frame width={420}>
            <LedgerPanel
              locale={locale}
              items={ledgerDays0to3(lang)}
              quotes={ledgerQuotes()}
              filter="Q-14"
              onFilterChange={inert}
            />
          </Frame>
          <Frame width={420}>
            <LedgerPanel
              locale={locale}
              items={ledgerDays0to3(lang)}
              quotes={ledgerQuotes()}
              filter="Q-02-none"
              onFilterChange={inert}
            />
          </Frame>
        </div>
      </Block>

      <Block title="Message box on its own" note="As it opens inside a Ledger entry.">
        <Frame width={560}>
          {standalone.kind === 'send' ? <MessageBox locale={locale} message={standalone.message} /> : null}
        </Frame>
      </Block>

      <Block title="After day 21">
        <ClosingSummary locale={locale} data={closingSummary} />
      </Block>

      <Block title="Footer" note="With a recorded run (sample values for layout, not a real run) and with no recording yet.">
        <Footer locale={locale} source={sourceRecordedSample} portfolioUrl={PORTFOLIO_URL} repoUrl="#repo" />
        <Footer locale={locale} source={sourceCastLabels} portfolioUrl={PORTFOLIO_URL} />
      </Block>
    </div>
  );
}

function Block(props: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="showcase__block">
      <div className="showcase__block-head">
        <h2 className="showcase__block-title">{props.title}</h2>
        {props.note ? <p className="showcase__note">{props.note}</p> : null}
      </div>
      <div className="showcase__block-body">{props.children}</div>
    </section>
  );
}

function Case(props: { label: string; children: ReactNode }) {
  return (
    <div className="showcase__case">
      <p className="showcase__case-label">{props.label}</p>
      <div className="showcase__case-body">{props.children}</div>
    </div>
  );
}

function Frame(props: { width: number; children: ReactNode }) {
  return (
    <div className="showcase__frame" style={{ maxWidth: props.width }}>
      {props.children}
    </div>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Showcase />
    </StrictMode>,
  );
}
