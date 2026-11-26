import { formatDate, formatDayLabel } from '../format';
import type { Day, Language, Locale } from '../model';
import type { Theme } from '../preferences';
import { strings } from '../strings';
import { Action, isRepeatClick } from './Action';
import { InlineError } from './Proposals';
import { Num } from './text';

const CAST_LANGUAGE: Language = 'hu';

export interface HeaderProps {
  locale: Locale;
  companyName: string;
  day: Day;
  /** After the last Demo day the primary button becomes "start again". */
  finished: boolean;
  /** The demo is playing the remaining days by itself. */
  playing: boolean;
  /** Day 0 shows one sentence of explanation under the header. */
  showIntro: boolean;
  /** A command is running; the day buttons wait. */
  busy?: boolean;
  /** The next day is being played; the primary button says so. */
  working?: boolean;
  /** A restart is under way. */
  restarting?: boolean;
  /** The day could not be moved on, or the demo could not start. */
  error?: string;
  onNextDay: () => void;
  onRestart: () => void;
  onTogglePlay: () => void;
}

export function Header(props: HeaderProps) {
  const { locale, day, finished, playing, busy = false, working = false, restarting = false } = props;
  const t = strings[locale.lang].header;
  // The Cast is Hungarian; a page in another language says so once.
  const dataNote = locale.lang !== CAST_LANGUAGE;
  // The page's h1 is the hero's; inside the demo's section the company is a name, not a heading.
  // The language and theme switches live in the page's navigation bar.
  return (
    <header className="header">
      <div className="wrap header__top">
        <div className="header__identity">
          <p className="header__company">{props.companyName}</p>
          <p className="header__note">{t.demoNote}</p>
        </div>
      </div>
      {/* From 768px the day and its buttons stay in reach under the page's bar while the visitor works the demo. */}
      <div className="header__sticky">
        <div className="wrap header__bar">
          <p className="header__day">
            <Num>
              <span className="header__day-number">{formatDayLabel(day, locale.lang)}</span>
              <span className="header__date">{formatDate(locale.startDate, day, locale.lang)}</span>
            </Num>
          </p>
          <div className="header__actions" role="group" aria-label={t.dayControls}>
            {finished ? (
              <>
                <p className="header__finished">{t.finished}</p>
                <div className="header__primary">
                  <Action className="btn btn--primary" busy={restarting} onClick={props.onRestart}>
                    {t.restart}
                  </Action>
                </div>
              </>
            ) : (
              <>
                <div className="header__primary">
                  <button
                    type="button"
                    className="btn btn--primary btn--stack"
                    data-primary="next-day"
                    aria-disabled={busy || playing || undefined}
                    aria-busy={working || undefined}
                    onClick={(event) => {
                      if (!busy && !playing && !isRepeatClick(event)) props.onNextDay();
                    }}
                  >
                    {/* Both labels take the same place, so the button keeps its width while it works. */}
                    <span className={working ? 'btn__label is-hidden' : 'btn__label'}>{t.nextDay}</span>
                    <span className={working ? 'btn__label' : 'btn__label is-hidden'}>{t.nextDayBusy}</span>
                  </button>
                </div>
                <Action
                  className="btn btn--quiet btn--stack"
                  busy={busy && !playing}
                  onClick={props.onTogglePlay}
                >
                  <span className={playing ? 'btn__label is-hidden' : 'btn__label'}>{t.autoplay}</span>
                  <span className={playing ? 'btn__label' : 'btn__label is-hidden'}>{t.autoplayStop}</span>
                </Action>
                <Action className="btn btn--quiet" busy={restarting} onClick={props.onRestart}>
                  {t.restart}
                </Action>
              </>
            )}
          </div>
        </div>
      </div>
      {props.error ? (
        <div className="wrap header__error">
          <InlineError message={props.error} />
        </div>
      ) : null}
      {props.showIntro || dataNote ? (
        <div className="wrap header__notes">
          {props.showIntro ? <p className="header__intro">{t.intro}</p> : null}
          {dataNote ? <p className="header__data-note">{t.dataNote}</p> : null}
        </div>
      ) : null}
    </header>
  );
}

export function LanguageSwitch(props: {
  current: Language;
  href: Readonly<Record<Language, string>>;
  onSelect?: (lang: Language) => void;
}) {
  const t = strings[props.current].header;
  const languages: Language[] = ['hu', 'en'];
  return (
    <nav className="lang-switch" aria-label={t.language}>
      {languages.map((lang) => (
        <a
          key={lang}
          href={props.href[lang]}
          hrefLang={lang}
          lang={lang}
          aria-current={lang === props.current ? 'true' : undefined}
          onClick={
            props.onSelect
              ? (event) => {
                  event.preventDefault();
                  props.onSelect?.(lang);
                }
              : undefined
          }
        >
          {t.languageShort[lang]}
          <span className="vh"> {t.languageNames[lang]}</span>
        </a>
      ))}
    </nav>
  );
}

export function ThemeSwitch(props: { lang: Language; theme: Theme; onChange: (theme: Theme) => void }) {
  const t = strings[props.lang].header;
  const light = props.theme === 'light';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={light}
      className="theme-switch"
      onClick={(event) => {
        if (!isRepeatClick(event)) props.onChange(light ? 'dark' : 'light');
      }}
    >
      <span className="theme-switch__track" aria-hidden="true">
        <span className="theme-switch__knob" />
      </span>
      <span className="vh">{t.lightTheme}</span>
    </button>
  );
}
