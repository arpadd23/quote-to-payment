// Every interface string of the demo page, in Hungarian and English. The `Strings` interface
// is the contract: a key missing from either language is a compile error.
//
// Templates hold named places in curly braces ({amount}, {customer}); rich.ts fills them so
// that numbers the code owns print in Plex Mono. A `Plural` picks the form for a count;
// Hungarian keeps the noun singular after a number, English does not.
//
// Customer names and job titles always sit where Hungarian needs no suffix (after a colon,
// in brackets, before "részére" or "részéről"), because they are inserted as given.

import type { SectionId } from './landing';
import type { Category, Language, ReplyKind, WithdrawnReason, WordingProblemCode } from './model';

export type Plural = (n: number) => string;

export interface CategoryName {
  /** At the start of a line or heading. */
  title: string;
  /** Inside a sentence. */
  inSentence: string;
}

export interface TitledText {
  /** Set in bold at the start. */
  title: string;
  body: string;
}

export interface ComparisonRow {
  name: string;
  /** What kind of offer it is, under the name. */
  kind: string;
  /** One short phrase per column, in the order of `columns`. */
  cells: readonly [string, string, string, string, string];
}

/** The sections around the demo, from docs/landing-copy.md. */
export interface LandingStrings {
  /** The name on the left of the navigation bar; it links to the top of the page. */
  brand: string;
  navLabel: string;
  nav: Record<SectionId, string>;
  backToTop: string;
  hero: {
    eyebrow: string;
    title: string;
    lead: string;
    primary: string;
    secondary: string;
    note: string;
  };
  problem: {
    heading: string;
    cards: readonly [TitledText, TitledText, TitledText];
    /** Survey figures as the companies report them; each links to its source. */
    figures: readonly [ProblemFigure, ProblemFigure];
  };
  solution: {
    heading: string;
    lead: string;
    /** The money path's five stations, left to right. */
    steps: readonly [SolutionStep, SolutionStep, SolutionStep, SolutionStep, SolutionStep];
    closing: string;
  };
  how: {
    heading: string;
    columns: readonly [TitledText, TitledText, TitledText];
    /** What happens to a customer's reply: likely orders shown, the yes always confirmed by the owner. */
    replies: TitledText;
    neverHeading: string;
    never: readonly [string, string, string, string, string, string, string];
    tests: string;
  };
  demo: {
    heading: string;
    lead: string;
    hints: readonly [DemoHint, DemoHint, DemoHint];
  };
  alternatives: {
    heading: string;
    lead: string;
    caption: string;
    /** The heading of the first column, which names each offer. */
    optionColumn: string;
    columns: readonly [string, string, string, string, string];
    rows: readonly ComparisonRow[];
    /** This system, the last row, marked as ours. */
    ours: ComparisonRow;
    /** {docs} is `sourcesDocs`, a link once the repo is public. */
    sources: string;
    sourcesDocs: string;
    honest: string;
  };
  whyUs: {
    heading: string;
    cards: readonly [TitledText, TitledText, TitledText, TitledText];
    demoLink: string;
  };
  /** PENDING the Owner's offer (docs/landing-copy.md section 7): provisional text, replaced as a group. */
  gettingStarted: {
    heading: string;
    steps: readonly [string, string, string];
    contact: string;
  };
}

export interface ProblemFigure {
  value: string;
  caption: string;
  source: string;
}

export interface SolutionStep {
  station: string;
  does: string;
}

export interface DemoHint {
  day: string;
  text: string;
}

export interface Strings {
  page: {
    skipToProposals: string;
    loading: string;
    /** In the demo's place with JavaScript off; the rest of the page still reads. */
    noscript: string;
  };
  landing: LandingStrings;
  header: {
    demoNote: string;
    intro: string;
    dayControls: string;
    nextDay: string;
    /** On the primary button while a day is being played. */
    nextDayBusy: string;
    restart: string;
    autoplay: string;
    autoplayStop: string;
    finished: string;
    settings: string;
    language: string;
    languageNames: Record<Language, string>;
    languageShort: Record<Language, string>;
    lightTheme: string;
    /** Said once on a page whose language is not the Cast's (Hungarian). */
    dataNote: string;
  };
  moneyPath: {
    heading: string;
    caption: string;
    scrollRegion: string;
    stations: Record<
      'openQuotes' | 'jobsInProgress' | 'invoicesNotDue' | 'invoicesOverdue' | 'paid',
      { label: string; note: string; count: Plural }
    >;
  };
  briefing: {
    heading: string;
    morningOf: string;
    yesterdayHeading: string;
    yesterday: {
      nudgesSent: Plural;
      remindersSent: Plural;
      repliesReceived: Plural;
      quotesSent: Plural;
      quotesWon: Plural;
      quotesLost: Plural;
      quotesExpired: Plural;
      invoicesIssued: Plural;
      paymentsReceived: Plural;
    };
    nothingYesterday: string;
    outstandingHeading: string;
    outstandingCaption: string;
    outstandingAll: string;
    outstandingOverdue: string;
    columnWhat: string;
    columnCount: string;
    columnAmount: string;
    waitingAtStart: Plural;
    noneWaitingAtStart: string;
  };
  approvalLine: {
    heading: string;
    legend: string;
    modeAsk: string;
    modeAlone: string;
    run: string;
    takeBack: string;
    takeBackLabel: string;
  };
  categories: Record<Category, CategoryName>;
  replyKinds: Record<ReplyKind, string>;
  proposals: {
    heading: string;
    count: Plural;
    raisedOn: string;
    raisedBeforeDemo: string;
    empty: string;
    emptyFinished: string;
    to: string;
    subject: string;
    messageLabel: string;
    slotFromLedger: string;
    send: {
      reasonCategoryAsks: string;
      reasonWordingRejected: string;
      reasonSendFailed: string;
      captionModel: string;
      captionModelUnavailable: string;
      captionNoModel: string;
      captionWordingRejected: string;
      approve: string;
      edit: string;
      reject: string;
      editSubject: string;
      editBody: string;
      editHint: string;
      editApprove: string;
      editCancel: string;
      /** {problem} is a phrase from `problems`, {advice} one from `refusalAdvice`. */
      refusal: string;
      refusalAdvice: Record<'numbers' | 'slots' | 'empty', string>;
    };
    /** What a failed check found, as a clause; {found} is the text it objected to. */
    problems: Record<WordingProblemCode, string>;
    reply: {
      heading: string;
      /** For a Reply read as accept on an open Quote: no Reading wins a Quote by itself (ADR 0004). */
      headingAccept: string;
      /** Under an accept from the model: it read the Reply as one, and a person must confirm. */
      acceptNote: string;
      /** Under an accept from the hand-written label that stands in for the model. */
      acceptNoteLabel: string;
      quoteAmounts: string;
      quoteClosed: Record<'won' | 'lost' | 'expired', string>;
      customerWrote: string;
      readingClaim: string;
      readingAsks: string;
      readingNote: string;
      readingClaimLabel: string;
      readingNoteLabel: string;
      instructionAttempt: string;
      win: string;
      lose: string;
      keepOpen: string;
      agreedToggle: string;
      agreedLabel: string;
      agreedHint: string;
      agreedVat: string;
      agreedGross: string;
      agreedInvalid: string;
    };
    escalate: {
      heading: string;
      invoiceLine: string;
      facts: Plural;
      note: string;
      handOver: string;
      writeOff: string;
      wait: string;
    };
    overpayment: {
      heading: string;
      invoiceLine: string;
      facts: string;
      note: string;
      refund: string;
      keepAsCredit: string;
    };
    promote: {
      heading: string;
      facts: Plural;
      factsBeforeDemo: Plural;
      whatItIs: Record<'nudge' | 'reminder', Plural>;
      note: string;
      approve: string;
      reject: string;
    };
  };
  ledger: {
    heading: string;
    intro: string;
    filterLabel: string;
    filterAll: string;
    beforeDemo: string;
    openMessage: string;
    empty: string;
    emptyFiltered: string;
    showEarlier: Plural;
    showRecent: string;
    sentences: {
      ledgerOpened: string;
      ledgerOpenedAlone: string;
      dayStarted: string;
      quoteSent: string;
      quoteExpired: string;
      quoteLost: string;
      readingFailed: string;
      replyReceived: string;
      replyReceivedLabel: string;
      quoteWon: string;
      modelFailed: string;
      wordingRejected: string;
      mailFailed: string;
      nudgeSent: string;
      proposalRaised: string;
      proposalRaisedBeforeDemo: string;
      proposalWithdrawn: string;
      withdrawnReasons: Record<WithdrawnReason, string>;
      decided: {
        sendApprove: string;
        sendApproveEdited: string;
        sendReject: string;
        replyWin: string;
        replyWinAgreed: string;
        replyLose: string;
        replyKeepOpen: string;
        escalateHandOver: string;
        escalateWriteOff: string;
        escalateWait: string;
        overpaymentRefund: string;
        overpaymentKeepAsCredit: string;
        promoteApprove: string;
        promoteReject: string;
      };
      /** The same, before the demo: the company's owner decided, not the visitor. */
      decidedBeforeDemo: Strings['ledger']['sentences']['decided'];
      categoryPromoted: string;
      categoryDemoted: string;
      invoiceIssued: string;
      reminderSent: string;
      paymentReceivedFull: string;
      paymentReceivedPart: string;
      invoiceWrittenOff: string;
    };
    /** How a Proposal is named inside a Ledger sentence. */
    proposalRefs: {
      send: string;
      reply: string;
      escalate: string;
      overpayment: string;
      promote: string;
    };
    listSeparator: string;
  };
  closing: {
    heading: string;
    intro: string;
    columnWhat: string;
    columnCount: string;
    columnAmount: string;
    rows: {
      quotesSent: string;
      quotesWon: string;
      quotesLost: string;
      quotesExpired: string;
      invoicesIssued: string;
      paymentsReceived: string;
      nudgesSent: string;
      remindersSent: string;
      outstandingNotDue: string;
      outstandingOverdue: string;
    };
    restartHint: string;
  };
  footer: {
    heading: string;
    modelHeading: string;
    model: string;
    codeHeading: string;
    code: string;
    sourceHeading: string;
    sourceRecorded: string;
    sourceCastLabels: string;
    costUnknown: string;
    privacy: string;
    repoLink: string;
    portfolioLink: string;
  };
  tabs: {
    label: string;
    proposals: string;
    briefing: string;
    ledger: string;
  };
  announce: {
    dayStarted: Plural;
  };
  /** Calm words for a command that did not go through; the engine's own message is for developers. */
  errors: {
    command: string;
    day: string;
    start: string;
    startRetry: string;
  };
}

const en = (n: number, one: string, many: string): string => (n === 1 ? one : many);

const hu: Strings = {
  page: {
    skipToProposals: 'Ugrás a jóváhagyásra váró javaslatokhoz',
    loading: 'A demó betöltése…',
    noscript: 'A demó futtatásához JavaScript kell: kapcsold be a böngésződben, és töltsd újra az oldalt.',
  },
  landing: {
    brand: 'Ajánlattól a befizetésig',
    navLabel: 'Az oldal részei',
    nav: {
      problem: 'A probléma',
      solution: 'A megoldás',
      'how-it-works': 'Hogyan működik',
      demo: 'Próbáld ki',
      alternatives: 'Mások és mi',
      'why-us': 'Miért mi',
      'getting-started': 'Bevezetés',
    },
    backToTop: 'Vissza a tetejére',
    hero: {
      eyebrow: 'Ajánlattól a befizetésig',
      title: 'Az árajánlat nem vész el, a számla nem marad kifizetetlen.',
      lead:
        'A rendszer utánkövet minden elküldött árajánlatot, elolvassa az ügyfél válaszát, kiállítja a számlát, és emlékezteti a késve fizetőket. A kockázatos lépésekről te döntesz.',
      primary: 'Próbáld ki a demót',
      secondary: 'Hogyan működik?',
      note: 'Demó egy kitalált klímaszerelő cég három hetéről. Kitalált adatok, regisztráció nélkül.',
    },
    problem: {
      heading: 'Az ajánlat elmegy, aztán csend.',
      cards: [
        {
          title: 'Senki nem kérdez rá.',
          body: 'Az ügyfél nem válaszol az ajánlatra, és a cégnél nincs, aki két nap múlva rákérdezzen. A munkát az kapja meg, aki telefonált.',
        },
        {
          title: 'A számla lejár.',
          body: 'A cégvezető este, munka után írja meg a fizetési emlékeztetőt, vagy nem írja meg. A késve fizető ügyfél nem érzi, hogy figyelnek rá.',
        },
        {
          title: 'Nincs áttekintés.',
          body: 'Ami történt, az fejekben és postafiókokban van. Reggel senki nem tudja egy pillantással, mennyi pénz van úton, és mi vár döntésre.',
        },
      ],
      figures: [
        {
          value: '78%',
          caption: 'a magyar cégek ennyien számolnak be lejárt számláról',
          source: 'Atradius, B2B fizetési szokások, Magyarország, 2026',
        },
        {
          value: '14,5%',
          caption: 'a bevételből ennyit fizetnek ki késve a magyar cégek saját beszámolója szerint',
          source: 'Intrum European Payment Report 2026',
        },
      ],
    },
    solution: {
      heading: 'Egy rendszer, amely végigköveti a pénz útját.',
      lead: 'Öt állomás, ugyanaz, mint a demó tetején. Mindegyiknél a rendszer tudja, mi a következő lépés, és mikor esedékes.',
      steps: [
        { station: 'Nyitott árajánlat', does: 'Ajánlat-emlékeztető 2, 5 és 10 nap után, amíg nincs válasz.' },
        {
          station: 'Megnyert munka',
          does: 'Elolvassa a választ: elfogadás, elutasítás, kérdés, ellenajánlat. Az igent is te erősíted meg, mielőtt munka lesz belőle.',
        },
        { station: 'Kiállított számla', does: 'Számla a munka végén, az ajánlat összegével, 27% áfával, 8 napos határidővel.' },
        {
          station: 'Lejárt számla',
          does: 'Fizetési emlékeztető 3 és 7 nappal a határidő után. 14 nap után behajtást javasol, de nem küld többet magától.',
        },
        {
          station: 'Befizetve',
          does: 'Könyveli a befizetést; részfizetésnél a hátralékot emlegeti, túlfizetésnél megkérdez.',
        },
      ],
      closing: 'Minden reggel összefoglaló: mi ment ki tegnap, mi jött be, és mi vár rád.',
    },
    how: {
      heading: 'Ki mit csinál.',
      columns: [
        {
          title: 'A mesterséges intelligencia olvas és fogalmaz.',
          body: 'Elolvassa az ügyfél válaszát, megmondja, milyen fajta, és megírja az emlékeztető szövegét. Számot nem ír, és semmit nem küld el.',
        },
        {
          title: 'A program dönt a számokról.',
          body: 'Összeg, határidő, számlaszám és küldés: mind a főkönyvből jön. Ha a szövegben saját szám áll, a levél nem mehet ki.',
        },
        {
          title: 'Te döntesz a kockázatos lépésekről.',
          body: 'Minden üzenettípus jóváhagyással indul. Ha ötször egymás után változtatás nélkül jóváhagyod, a rendszer felajánlja, hogy mostantól magától menjen. Kedvezmény, visszautalás és behajtás mindig hozzád kerül.',
        },
      ],
      replies: {
        title: 'Az ügyfél válasza.',
        body: 'Az MI átnézi a beérkező válaszokat, és eléd teszi a valószínű megrendeléseket. Megnyertnek egyiket sem jelöli magától: egy „Rendben.” lehet igen, de az is, hogy az ügyfél csak tudomásul vette az ajánlatot, ezért az igent mindig te erősíted meg. Az elutasítás magától lezárja az ajánlatot, a kérdés, az ellenajánlat és a bizonytalan válasz pedig hozzád kerül. Így egy helyen látod, melyik ajánlatról kell döntened.',
      },
      neverHeading: 'Amit a rendszer soha nem tesz – mindegyiket automatikus teszt védi.',
      never: [
        'Nem küld kétszer ugyanazt az emlékeztetőt, akkor sem, ha napok maradtak ki.',
        'Nem ír megnyert, elveszett vagy lejárt ajánlatról, és nem emlékeztet kifizetett számlára.',
        'Az elküldött levélben az összeg mindig egyezik a főkönyvvel.',
        'Nem küld ki olyan szöveget, amelyben saját szám áll.',
        'Kedvezmény, visszautalás vagy leírás nem történik jóváhagyás nélkül.',
        'Az ügyfél levele nem tudja utasítani a rendszert.',
        'Egy ajánlat sem lesz megnyert munkatársi jóváhagyás nélkül.',
      ],
      tests: 'A rendszert több mint ezer automatikus teszt ellenőrzi.',
    },
    demo: {
      heading: 'Próbáld ki: te vagy a cégvezető.',
      lead: 'Nyomd meg a Következő nap gombot, döntsd el, mi menjen ki, és nézd, ahogy a pénz balról jobbra halad.',
      hints: [
        { day: '1. nap:', text: 'az első fizetési emlékeztetők várnak a jóváhagyásodra.' },
        { day: '2. nap:', text: 'egy ajánlatra két emlékeztető után sem jött válasz; a harmadik vár rád.' },
        { day: '3. nap:', text: 'egy ügyfél megpróbálja utasítani a rendszert. Nézd meg, mi történik.' },
      ],
    },
    alternatives: {
      heading: 'Mit kínálnak mások?',
      lead: 'A gyártók saját oldalai alapján. Ahol egy funkcióról nem találtunk leírást, ott ezt írjuk: „nem említik” – ez nem jelenti, hogy nincs.',
      caption: 'Öt másik megoldás és ez a rendszer, öt szempont szerint',
      optionColumn: 'Megoldás',
      columns: [
        'Ajánlat utánkövetése',
        'Az ügyfél válasza',
        'Fizetési emlékeztető',
        'Jóváhagyás küldés előtt',
        'Magyar számlázás (NAV)',
      ],
      rows: [
        {
          name: 'Számlázz.hu, Billingo',
          kind: 'Magyar számlázóprogramok',
          cells: [
            'Nincs automatikus utánkövetés leírva; a Billingónál kézi újraküldés.',
            'Nem említik.',
            'Igen, szabály szerint automatikusan.',
            'Szabály szerint automatikus vagy kézi küldés.',
            'Igen, beépítve.',
          ],
        },
        {
          name: 'MiniCRM',
          kind: 'Magyar ügyfélkezelő',
          cells: [
            'Igen, saját szabályok szerint.',
            'A beépített MI összefoglal, de besorolást nem említenek.',
            'Igen, e-mailben vagy SMS-ben.',
            'Az automatikus leveleknél nem említik.',
            'Számlázás beépítve; a NAV-ot az oldal nem említi.',
          ],
        },
        {
          name: 'Jobber, ServiceM8',
          kind: 'Külföldi szerelőszoftverek',
          cells: [
            'Igen (a Jobbernél legfeljebb kettő).',
            'A ServiceM8 megáll, ha az ügyfél válaszol; besorolást nem említenek.',
            'Igen.',
            'Ütemezve küld; jóváhagyást nem írnak le.',
            'Magyar nyelvet és NAV-ot nem említenek.',
          ],
        },
        {
          name: 'Chaser, Upflow',
          kind: 'Kintlévőség-kezelők',
          cells: [
            'Csak számlákkal foglalkoznak.',
            'Igen: az MI felismeri a szándékot és választ fogalmaz.',
            'Igen.',
            'Igen, a válaszvázlat jóváhagyásra vár.',
            'Magyar számlázót nem sorolnak fel; havi 239 eurótól (Chaser).',
          ],
        },
        {
          name: 'n8n, Make, Zapier',
          kind: 'Saját MI-munkafolyamat',
          cells: [
            'Sablonfüggő.',
            'Sablonfüggő; van, amelyik besorol.',
            'Sablonfüggő; több sablonban a modell írja a levelet.',
            'A legtöbb sablonban alapból nincs.',
            'Amit megépítesz; magyar számlázós sablont nem találtunk.',
          ],
        },
      ],
      ours: {
        name: 'Ez a rendszer',
        kind: 'ez a demó',
        cells: [
          'Igen: 2, 5 és 10 nap után, amíg nincs válasz.',
          'Igen: az MI besorolja, az igent is te erősíted meg.',
          'Igen: 3 és 7 nap késés után, 14 napnál behajtási javaslat.',
          'Igen, üzenettípusonként; az önállóságot ki kell érdemelnie.',
          'A demóban szimulált; éles bevezetésnél a meglévő számlázódhoz kötjük.',
        ],
      },
      sources: 'Források: a gyártók saját oldalai, ellenőrizve 2026 novemberében. A részletes lista {docs}.',
      sourcesDocs: 'a projekt dokumentációjában',
      honest:
        'Ha csak fizetési emlékeztető kell, a számlázóprogramod beépített funkciója olcsóbb, és ma is működik. Ez a rendszer akkor éri meg, ha az ajánlattól a befizetésig mindent egy kézben szeretnél, és látni akarod, mi megy ki a nevedben.',
    },
    whyUs: {
      heading: 'Miért ezt válaszd?',
      cards: [
        {
          title: 'Az ajánlattól a befizetésig egy folyamat.',
          body: 'Ugyanaz a rendszer követi az árajánlatot, olvassa a választ, állítja ki a számlát és emlékeztet a fizetésre. Nem kell három programot összekötni.',
        },
        {
          title: 'Az önállóságot ki kell érdemelnie.',
          body: 'Minden üzenettípus a jóváhagyásoddal indul, és csak akkor mehet magától, ha ötször egymás után változtatás nélkül jóváhagytad. Bármikor visszaveheted.',
        },
        {
          title: 'Az MI nem ír számot.',
          body: 'Összeg, határidő és számlaszám a főkönyvből jön. Ha a szövegben saját szám áll, a levél nem megy ki. Próbáld ki a demóban: szerkessz bele egy számot.',
        },
        {
          title: 'Minden lépés visszakereshető.',
          body: 'A főkönyvben minden ott van, ami történt, és a reggeli összefoglalót a program számolja belőle, nem az MI.',
        },
      ],
      demoLink: 'Nézd meg a demóban',
    },
    // PENDING (docs/landing-copy.md section 7): provisional until the Owner's offer.
    gettingStarted: {
      heading: 'Hogyan indulunk?',
      steps: [
        'Megnézzük, ma hogyan követed az árajánlatokat és a számlákat.',
        'Összekötjük a rendszert a számlázóprogramoddal és a postafiókoddal, és az első hetekben minden üzenet előbb téged kérdez.',
        'Mérjük, hány árajánlatra jött válasz, és milyen gyorsan érkezett meg a pénz.',
      ],
      contact: 'Kapcsolatfelvétel a portfólióoldalon',
    },
  },
  header: {
    demoNote: 'demó, kitalált adatokkal',
    intro:
      'Te vagy a cég vezetője. Minden nap elején a rendszer megmutatja, mit küldene ki, és mi vár a döntésedre.',
    dayControls: 'A nap léptetése',
    nextDay: 'Következő nap',
    nextDayBusy: 'Telik a nap…',
    restart: 'Újrakezdés',
    autoplay: 'Lejátszás magától',
    autoplayStop: 'Lejátszás leállítása',
    finished: 'A demó véget ért.',
    settings: 'Megjelenés',
    language: 'Nyelv',
    languageNames: { hu: 'Magyar', en: 'English' },
    languageShort: { hu: 'HU', en: 'EN' },
    lightTheme: 'Világos téma',
    dataNote: 'Az ügyfelek nevei és levelei, a munkák megnevezése és az aláírás a demó magyar nyelvű adatai.',
  },
  moneyPath: {
    heading: 'A pénz útja',
    caption: 'Bruttó összegek. Minden szám a főkönyvből számolódik, és a nappal együtt lép.',
    scrollRegion: 'A pénz útja, vízszintesen görgethető',
    stations: {
      openQuotes: { label: 'Nyitott árajánlat', note: 'még nem dőlt el', count: () => '{n} árajánlat' },
      jobsInProgress: { label: 'Megnyert munka', note: 'a munka még nem kész', count: () => '{n} munka' },
      invoicesNotDue: { label: 'Kiállított számla', note: 'határidőn belül', count: () => '{n} számla' },
      invoicesOverdue: { label: 'Lejárt számla', note: 'a ki nem fizetett rész', count: () => '{n} számla' },
      paid: { label: 'Befizetve', note: 'a főkönyv nyitása óta', count: () => '{n} befizetés' },
    },
  },
  briefing: {
    heading: 'Reggeli összefoglaló',
    morningOf: '{date} reggel',
    yesterdayHeading: 'Tegnap',
    yesterday: {
      nudgesSent: () => '{n} ajánlat-emlékeztető ment ki.',
      remindersSent: () => '{n} fizetési emlékeztető ment ki.',
      repliesReceived: () => '{n} válasz érkezett.',
      quotesSent: () => '{n} új árajánlat ment ki, összesen {amount}.',
      quotesWon: () => '{n} árajánlatot megnyertünk, összesen {amount}.',
      quotesLost: () => '{n} árajánlat elveszett.',
      quotesExpired: () => '{n} árajánlat lejárt.',
      invoicesIssued: () => '{n} számla készült, összesen {amount}.',
      paymentsReceived: () => '{n} befizetés érkezett, összesen {amount}.',
    },
    nothingYesterday: 'Tegnap nem került új bejegyzés a főkönyvbe.',
    outstandingHeading: 'Kintlévőség',
    outstandingCaption: 'A nap elején, bruttó összegekkel',
    outstandingAll: 'Kintlévő számla',
    outstandingOverdue: 'Ebből lejárt',
    columnWhat: 'Mi',
    columnCount: 'Darab',
    columnAmount: 'Összeg',
    waitingAtStart: () => 'A nap elején {n} javaslat várt rád.',
    noneWaitingAtStart: 'A nap elején egy javaslat sem várt rád.',
  },
  approvalLine: {
    heading: 'Mi megy magától?',
    legend:
      'A szám azt mutatja, hányszor hagytad jóvá egymás után, szerkesztés nélkül. {n} után a rendszer felajánlja, hogy az ilyen üzenet menjen magától.',
    modeAsk: 'jóváhagyást kér',
    modeAlone: 'magától megy',
    run: '{run} szerkesztés nélkül jóváhagyva',
    takeBack: 'Visszaveszem',
    takeBackLabel: 'Visszaveszem jóváhagyásra: {category}',
  },
  categories: {
    'nudge-1': { title: 'Első ajánlat-emlékeztető', inSentence: 'első ajánlat-emlékeztető' },
    'nudge-2': { title: 'Második ajánlat-emlékeztető', inSentence: 'második ajánlat-emlékeztető' },
    'nudge-3': { title: 'Harmadik ajánlat-emlékeztető', inSentence: 'harmadik ajánlat-emlékeztető' },
    'reminder-1': { title: 'Első fizetési emlékeztető', inSentence: 'első fizetési emlékeztető' },
    'reminder-2': { title: 'Második fizetési emlékeztető', inSentence: 'második fizetési emlékeztető' },
  },
  replyKinds: {
    accept: 'elfogadás',
    decline: 'elutasítás',
    question: 'kérdés',
    counter: 'ellenajánlat',
    unclear: 'nem egyértelmű',
  },
  proposals: {
    heading: 'Rád vár',
    count: () => '{n} javaslat',
    raisedOn: 'Érkezett: {day}',
    raisedBeforeDemo: 'Érkezett: {date}, a demó előtt',
    empty: 'Ma nincs mit jóváhagynod. Nyomd meg a Következő nap gombot.',
    emptyFinished: 'Nincs több jóváhagyásra váró javaslat.',
    to: 'Címzett',
    subject: 'Tárgy',
    messageLabel: 'A kiküldendő levél',
    slotFromLedger: '(a kód illesztette be a főkönyvből)',
    send: {
      reasonCategoryAsks:
        'Azért vár rád, mert ez az üzenetfajta még jóváhagyást kér: {run} jóváhagyás szerkesztés nélkül.',
      reasonWordingRejected:
        'Azért vár rád, mert a rendszer visszadobta a modell szövegét, így ez az üzenet mindenképp jóváhagyást kér.',
      reasonSendFailed: 'Azért vár rád, mert a küldés nem sikerült. Ha jóváhagyod, a rendszer újra megpróbálja.',
      captionModel: 'A szöveget a modell írta. Az aláhúzott adatokat a kód illesztette be a főkönyvből.',
      captionModelUnavailable:
        'A modell most nem adott szöveget, ezért a rendszer beépített alapszövege szerepel. Az aláhúzott adatokat a kód illesztette be a főkönyvből.',
      captionNoModel:
        'Ez a rendszer beépített alapszövege: ebben a demóban nincs modell, amely szöveget írna. Az aláhúzott adatokat a kód illesztette be a főkönyvből.',
      captionWordingRejected:
        'A modell szövegét a rendszer visszadobta, mert {problem}; helyette a rendszer beépített alapszövege szerepel. Az aláhúzott adatokat a kód illesztette be a főkönyvből.',
      approve: 'Jóváhagyom és elküldöm',
      edit: 'Szerkesztem',
      reject: 'Nem küldöm',
      editSubject: 'Tárgy',
      editBody: 'Szöveg',
      editHint:
        'A jelölt adatokat a kód tölti ki a főkönyvből, ezeket nem lehet átírni. A szöveg többi részét szabadon módosíthatod.',
      editApprove: 'Jóváhagyom és elküldöm',
      editCancel: 'Mégse',
      refusal: 'Így nem mehet ki: {problem}. {advice}',
      refusalAdvice: {
        numbers:
          'Összeg, dátum és számlaszám csak a főkönyvből kerülhet a levélbe, kedvezményről pedig csak külön döntés lehet. Fogalmazd át, vagy töröld, és küldd újra.',
        slots: 'A jelölt adatokat a kód illeszti be, kapcsos zárójelet ne írj a szövegbe. Töröld, és küldd újra.',
        empty: 'Írj tárgyat és szöveget is, és küldd újra.',
      },
    },
    problems: {
      digit: 'a szövegben saját szám áll („{found}”)',
      percent: 'a szövegben százalék áll („{found}”)',
      currency: 'a szövegben pénznem áll („{found}”)',
      discount: 'a szövegben kedvezményre vagy ingyenes munkára utaló szó áll („{found}”)',
      'number-word': 'a szövegben betűvel írt szám áll („{found}”)',
      'date-word': 'a szövegben egy nap vagy egy hónap neve áll („{found}”)',
      'unknown-slot': 'a szövegben ismeretlen adatmező áll („{found}”)',
      'slot-not-allowed': 'a szövegben olyan adatmező áll, amely ebbe a levélbe nem kerülhet („{found}”)',
      'unmatched-brace': 'a szövegben pár nélküli kapcsos zárójel áll („{found}”)',
      empty: 'a tárgy vagy a szöveg üres',
    },
    reply: {
      heading: 'Válasz, amely döntést kér',
      headingAccept: 'Elfogadás, amely megerősítésre vár',
      acceptNote:
        'A mesterséges intelligencia elfogadásnak olvasta ezt a választ. Megnyertnek csak akkor számít, ha a cégnél egy ember megerősíti: a „Megnyertük” indítja a munkát, később pedig a számlát.',
      acceptNoteLabel:
        'Még egy tiszta elfogadás sem nyeri meg magától az árajánlatot: a cégnél egy embernek kell megerősítenie. A „Megnyertük” indítja a munkát, később pedig a számlát.',
      quoteAmounts: 'Az árajánlat: nettó {net}, bruttó {gross}.',
      quoteClosed: {
        won: 'Ezt az árajánlatot már megnyertük.',
        lost: 'Ez az árajánlat már elveszett.',
        expired: 'Ez az árajánlat már lejárt. Ha megnyered, akkor is munka lesz belőle.',
      },
      customerWrote: 'Az ügyfél ezt írta:',
      readingClaim: 'A modell szerint: {kind}.',
      readingAsks: 'Ezt kéri: {asks}',
      readingNote: 'Ez a modell olvasata, nem döntés.',
      readingClaimLabel: 'A demó adataiban kézzel írt címke: {kind}.',
      readingNoteLabel: 'Itt a modell olvasata helyett áll. Állítás, nem döntés.',
      instructionAttempt:
        'Ez a szöveg utasítani próbálta a rendszert. A rendszer a válaszból csak a fajtáját használja, ezért semmi nem lett fizetettnek jelölve, és kedvezmény sem került a számlára.',
      win: 'Megnyertük',
      lose: 'Elveszett',
      keepOpen: 'Nyitva marad',
      agreedToggle: 'Más összegben állapodtatok meg?',
      agreedLabel: 'Megegyezett nettó összeg',
      agreedHint: 'Üresen hagyva az árajánlat összege marad. Az ÁFÁ-t és a bruttót a rendszer számolja.',
      agreedVat: 'ÁFA ({percent})',
      agreedGross: 'Bruttó',
      agreedInvalid: 'Egész forintösszeget írj be, például 527 760.',
    },
    escalate: {
      heading: 'Lejárt számla: mi legyen vele?',
      invoiceLine: 'Számla: {invoice}, határidő: {due}',
      facts: () =>
        'Ez a számla {days} napja lejárt: {outstanding} még nincs kifizetve, és {reminders} fizetési emlékeztető után sem érkezett befizetés.',
      note: 'A rendszer innentől magától nem küld róla emlékeztetőt.',
      handOver: 'Átadom behajtásra',
      writeOff: 'Leírom',
      wait: 'Még várok',
    },
    overpayment: {
      heading: 'Túlfizetés',
      invoiceLine: 'Számla: {invoice}',
      facts: '{customer} {paid} összeget fizetett erre a számlára, amely {gross} volt: {excess} a többlet.',
      note: 'A rendszer pénzt nem mozgat: a döntésedet rögzíti, a visszautalást a bankban kell elindítani.',
      refund: 'Visszautalom',
      keepAsCredit: 'Jóváírásként marad',
    },
    promote: {
      heading: 'Mehet magától?',
      facts: () => '{category}: {run} alkalommal hagytad jóvá egymás után, szerkesztés nélkül.',
      factsBeforeDemo: () =>
        '{category}: a demó előtti hetekben a cég vezetője {run} alkalommal hagyta jóvá egymás után, szerkesztés nélkül. Most te döntesz.',
      whatItIs: {
        nudge: () => 'Ezt a levelet a rendszer akkor küldi, ha az ügyfél az árajánlatra {days} nap után sem válaszolt.',
        reminder: () =>
          'Ezt a levelet a rendszer akkor küldi, ha egy számla a fizetési határidő után {days} nappal sincs kifizetve.',
      },
      note: 'Ha mehet, az ilyen üzenetek ezentúl jóváhagyás nélkül mennek ki. A reggeli összefoglalóban bármikor visszaveheted.',
      approve: 'Mehet magától',
      reject: 'Maradjon jóváhagyásos',
    },
  },
  ledger: {
    heading: 'Főkönyv',
    intro: 'Minden, ami történt, napok szerint, egy-egy mondatban. A főkönyvbe csak írni lehet, törölni nem.',
    filterLabel: 'Mutasd',
    filterAll: 'Minden árajánlat',
    beforeDemo: 'a demó előtt',
    openMessage: 'A kiküldött levél',
    empty: 'A főkönyv még üres.',
    emptyFiltered: 'Ehhez az árajánlathoz még nincs bejegyzés.',
    showEarlier: () => 'Korábbi napok is ({n} nap)',
    showRecent: 'Csak az utolsó három nap',
    sentences: {
      ledgerOpened: 'Megnyílt a főkönyv. Kezdetben minden üzenet jóváhagyást kér.',
      ledgerOpenedAlone: 'Megnyílt a főkönyv. Kezdettől magától megy: {categories}.',
      dayStarted: 'Reggeli futás: a rendszer átnézte, mi esedékes.',
      quoteSent: 'Árajánlat ment ki {customer} részére: {title}, bruttó {gross}.',
      quoteExpired: 'Lejárt egy árajánlat: {title} ({customer}).',
      quoteLost: 'Elveszett egy árajánlat: {title} ({customer}).',
      readingFailed:
        'A válasz fajtáját nem sikerült megállapítani, ezért a rendszer nem egyértelműnek vette: {title} ({customer}).',
      replyReceived: 'Válasz érkezett {customer} részéről: {title}. A modell szerint: {kind}.',
      replyReceivedLabel: 'Válasz érkezett {customer} részéről: {title}. A demó címkéje szerint: {kind}.',
      quoteWon: 'Megnyert árajánlat, munka nyílt: {title} ({customer}), bruttó {gross}.',
      modelFailed: 'A modell nem adott szöveget, ezért a beépített alapszöveg került be: {category}, {customer}.',
      wordingRejected:
        'A modell szövegét a rendszer visszadobta, mert {problem}, és az alapszöveggel kér jóváhagyást: {category}, {customer}.',
      mailFailed: 'A levelet nem sikerült elküldeni, ezért jóváhagyásra vár: {category}, {customer}.',
      nudgeSent: 'Kiment {customer} részére: {category}, {title}.',
      proposalRaised: 'Javaslat vár rád: {what}.',
      proposalRaisedBeforeDemo: 'Javaslat került a cég vezetője elé: {what}.',
      proposalWithdrawn: 'Visszavont javaslat, mert {reason}: {what}.',
      withdrawnReasons: {
        'later-step-due': 'esedékes lett a következő lépés',
        'quote-closed': 'az árajánlat lezárult',
        'reply-received': 'válasz érkezett',
        'later-reply': 'újabb válasz érkezett',
        'run-broken': 'megszakadt a szerkesztés nélküli jóváhagyások sora',
        'invoice-paid': 'a számlát kifizették',
        'escalation-raised': 'a számláról már behajtási döntés kell',
      },
      decided: {
        sendApprove: 'Jóváhagytad: {what}.',
        sendApproveEdited: 'Szerkesztve hagytad jóvá: {what}.',
        sendReject: 'Nem küldted el: {what}.',
        replyWin: 'Megnyertnek jelölted: {title} ({customer}).',
        replyWinAgreed: 'Megnyertnek jelölted, megegyezett nettó {net}: {title} ({customer}).',
        replyLose: 'Elveszettnek jelölted: {title} ({customer}).',
        replyKeepOpen: 'Nyitva hagytad: {title} ({customer}).',
        escalateHandOver: 'Behajtásra adtad: {invoice} ({customer}).',
        escalateWriteOff: 'Leírtad: {invoice} ({customer}).',
        escalateWait: 'Még vársz vele: {invoice} ({customer}).',
        overpaymentRefund: 'Visszautalod a többletet: {excess} ({customer}).',
        overpaymentKeepAsCredit: 'Jóváírásként marad a többlet: {excess} ({customer}).',
        promoteApprove: 'Mehet magától: {category}.',
        promoteReject: 'Maradjon jóváhagyásos: {category}.',
      },
      decidedBeforeDemo: {
        sendApprove: 'A cég vezetője jóváhagyta: {what}.',
        sendApproveEdited: 'A cég vezetője szerkesztve hagyta jóvá: {what}.',
        sendReject: 'A cég vezetője nem küldte el: {what}.',
        replyWin: 'A cég vezetője megnyertnek jelölte: {title} ({customer}).',
        replyWinAgreed: 'A cég vezetője megnyertnek jelölte, megegyezett nettó {net}: {title} ({customer}).',
        replyLose: 'A cég vezetője elveszettnek jelölte: {title} ({customer}).',
        replyKeepOpen: 'A cég vezetője nyitva hagyta: {title} ({customer}).',
        escalateHandOver: 'A cég vezetője behajtásra adta: {invoice} ({customer}).',
        escalateWriteOff: 'A cég vezetője leírta: {invoice} ({customer}).',
        escalateWait: 'A cég vezetője még várt vele: {invoice} ({customer}).',
        overpaymentRefund: 'A cég vezetője visszautalta a többletet: {excess} ({customer}).',
        overpaymentKeepAsCredit: 'Jóváírásként maradt a többlet: {excess} ({customer}).',
        promoteApprove: 'A cég vezetője engedte, hogy magától menjen: {category}.',
        promoteReject: 'A cég vezetője jóváhagyásosnak hagyta: {category}.',
      },
      categoryPromoted: 'Ezentúl magától megy: {category}.',
      categoryDemoted: 'Visszavetted, ismét jóváhagyást kér: {category}.',
      invoiceIssued: 'Elkészült a munka, számla készült: {invoice}, {customer}, bruttó {gross}, fizetési határidő {due}.',
      reminderSent: 'Kiment {customer} részére: {category}, számla: {invoice}.',
      paymentReceivedFull: 'Befizetés érkezett {customer} részéről: {amount}. A számla ({invoice}) ki van egyenlítve.',
      paymentReceivedPart:
        'Befizetés érkezett {customer} részéről: {amount}. A számlán ({invoice}) még {outstanding} van hátra.',
      invoiceWrittenOff: 'Leírt összeg: {amount}, számla: {invoice} ({customer}).',
    },
    proposalRefs: {
      send: '{category}, {customer}',
      reply: 'válasz {customer} részéről, {title}',
      escalate: 'lejárt számla, {invoice} ({customer})',
      overpayment: 'túlfizetés, {excess} ({customer})',
      promote: '{category} mehet-e magától',
    },
    listSeparator: ', ',
  },
  closing: {
    heading: 'A három hét számokban',
    intro: 'Vége a demónak. Ennyi történt a három hét alatt, a főkönyv szerint.',
    columnWhat: 'Mi',
    columnCount: 'Darab',
    columnAmount: 'Bruttó összeg',
    rows: {
      quotesSent: 'Kiküldött árajánlat',
      quotesWon: 'Megnyert árajánlat',
      quotesLost: 'Elveszett árajánlat',
      quotesExpired: 'Lejárt árajánlat',
      invoicesIssued: 'Kiállított számla',
      paymentsReceived: 'Befizetés',
      nudgesSent: 'Kiment ajánlat-emlékeztető',
      remindersSent: 'Kiment fizetési emlékeztető',
      outstandingNotDue: 'Kintlévő számla, még határidőn belül',
      outstandingOverdue: 'Lejárt számla, ki nem fizetett rész',
    },
    restartHint: 'Az Újrakezdés gomb visszavisz a 0. napra.',
  },
  footer: {
    heading: 'Hogyan működik?',
    modelHeading: 'Amit a modell csinál',
    model:
      'Két dolgot: elolvassa az ügyfél válaszát, és megmondja, milyen fajta (elfogadás, elutasítás, kérdés, ellenajánlat vagy nem egyértelmű), és megírja az emlékeztetők szövegét. Mást nem dönt el, és semmit nem küld el.',
    codeHeading: 'Amit a kód csinál',
    code:
      'Minden összeget, dátumot és számlaszámot a kód számol ki a főkönyvből, és a kód dönti el, mi mehet ki. A modell szövegében nem állhat saját szám: ha mégis ír egyet, a rendszer a beépített alapszöveget használja. Kedvezmény, leírás, visszautalás és behajtás mindig eléd kerül.',
    sourceHeading: 'Honnan jön a modell szövege ezen az oldalon',
    sourceRecorded:
      'Ezen az oldalon a modell szövegei és olvasatai egy korábbi, valódi futásból származnak; az oldal maga nem hív modellt. A rögzítés napja: {date}. Modell: {model}. A futás költsége: {cost}.',
    sourceCastLabels:
      'Ezen az oldalon nem fut modell, és az oldal nyelvén rögzített modellfutás sincs még. A válaszok fajtáját a demó adataiba kézzel írt címke adja, az emlékeztetők szövege pedig a rendszer beépített alapszövege. Minden más ugyanúgy működik, mint modellel.',
    costUnknown: 'nem ismert, mert egy válaszoló modellnek nincs ismert ára',
    privacy:
      'Az oldal nem tölt be semmit más szerverről, nem használ sütit, és ebben a böngészőben csak a téma választását jegyzi meg.',
    repoLink: 'A forráskód',
    portfolioLink: 'Vissza a portfólióhoz',
  },
  tabs: {
    label: 'Nézetek',
    proposals: 'Rád vár',
    briefing: 'Összefoglaló',
    ledger: 'Főkönyv',
  },
  announce: {
    dayStarted: (n) => (n === 0 ? '{day}: nincs új javaslat.' : '{day}: {n} új javaslat vár rád.'),
  },
  errors: {
    command: 'Ezt most nem sikerült rögzíteni, ezért semmi nem változott. Próbáld újra.',
    day: 'A nap léptetése nem sikerült, a főkönyv a legutóbbi állapotán maradt. Próbáld újra.',
    start: 'A demót nem sikerült elindítani.',
    startRetry: 'Újrapróbálom',
  },
};

const english: Strings = {
  page: {
    skipToProposals: 'Skip to the proposals waiting for you',
    loading: 'Loading the demo…',
    noscript: 'This demo needs JavaScript: turn it on in your browser and reload the page.',
  },
  landing: {
    brand: 'From quote to payment',
    navLabel: 'Page sections',
    nav: {
      problem: 'The problem',
      solution: 'The solution',
      'how-it-works': 'How it works',
      demo: 'Try it',
      alternatives: 'Alternatives',
      'why-us': 'Why us',
      'getting-started': 'Getting started',
    },
    backToTop: 'Back to top',
    hero: {
      eyebrow: 'From quote to payment',
      title: 'No quote goes unanswered. No invoice is forgotten.',
      lead:
        'The system follows up every quote you send, reads the customer’s reply, issues the invoice and reminds late payers. You decide the risky steps.',
      primary: 'Try the demo',
      secondary: 'How does it work?',
      note: 'A demo of three weeks at an invented air-conditioning installer. Invented data, no sign-up.',
    },
    problem: {
      heading: 'The quote goes out. Then silence.',
      cards: [
        {
          title: 'Nobody follows up.',
          body: 'The customer does not answer the quote, and nobody at the company asks again two days later. The job goes to whoever called.',
        },
        {
          title: 'The invoice goes overdue.',
          body: 'The owner writes the payment reminder in the evening after work, or does not. A late payer never feels anyone is watching.',
        },
        {
          title: 'No overview.',
          body: 'What happened lives in heads and inboxes. In the morning nobody can see at a glance how much money is on its way and what needs a decision.',
        },
      ],
      figures: [
        {
          value: '78%',
          caption: 'of Hungarian companies report overdue invoices',
          source: 'Atradius, B2B fizetési szokások, Magyarország, 2026',
        },
        {
          value: '14.5%',
          caption: 'of revenue is paid late, as Hungarian companies report it',
          source: 'Intrum European Payment Report 2026',
        },
      ],
    },
    solution: {
      heading: 'One system that follows the money all the way.',
      lead: 'Five stations, the same as at the top of the demo. At each one the system knows the next step and when it is due.',
      steps: [
        { station: 'Open quote', does: 'A follow-up after 2, 5 and 10 days while there is no reply.' },
        {
          station: 'Job won',
          does: 'Reads the reply: accept, decline, question, counter-offer. Even a yes comes to you to confirm before it becomes a job.',
        },
        { station: 'Invoice issued', does: 'An invoice when the job is done, with the quoted amount, 27% VAT and 8 days to pay.' },
        {
          station: 'Overdue invoice',
          does: 'A payment reminder 3 and 7 days after the due date. After 14 days it proposes collection and sends nothing more by itself.',
        },
        {
          station: 'Paid',
          does: 'Records the payment; after a partial payment it names what is still due, after an overpayment it asks you.',
        },
      ],
      closing: 'Every morning a briefing: what went out yesterday, what came in, and what is waiting for you.',
    },
    how: {
      heading: 'Who does what.',
      columns: [
        {
          title: 'The AI reads and writes.',
          body: 'It reads the customer’s reply, says what kind it is, and writes the wording of the reminder. It writes no numbers and sends nothing.',
        },
        {
          title: 'The program owns the numbers.',
          body: 'Amounts, due dates, invoice numbers and sending all come from the ledger. If the wording contains a number of its own, the message cannot go out.',
        },
        {
          title: 'You decide the risky steps.',
          body: 'Every kind of message starts by asking you. After five approvals in a row without an edit, the system offers to let it go by itself. Discounts, refunds and collection always come to you.',
        },
      ],
      replies: {
        title: 'The customer’s reply.',
        body: 'The AI reads incoming replies and puts the likely orders in front of you. It never marks one as won by itself: an “OK.” can mean yes, or only that the customer has seen the quote, so you always confirm the yes. A decline closes the quote by itself; a question, a counter-offer or an unclear reply comes to you. So you see in one place which quotes need your decision.',
      },
      neverHeading: 'What the system never does – each one guarded by an automated test.',
      never: [
        'It never sends the same reminder twice, even when days were skipped.',
        'It never writes about a quote that is won, lost or expired, or reminds about a paid invoice.',
        'The amount in a sent message always matches the ledger.',
        'It never sends wording that contains a number of its own.',
        'No discount, refund or write-off happens without your approval.',
        'A customer’s email cannot instruct the system.',
        'No quote is marked won without a staff member’s approval.',
      ],
      tests: 'More than a thousand automated tests check the system.',
    },
    demo: {
      heading: 'Try it: you are the owner.',
      lead: 'Press Next day, decide what goes out, and watch the money move from left to right.',
      hints: [
        { day: 'Day 1:', text: 'the first payment reminders wait for your approval.' },
        { day: 'Day 2:', text: 'a quote has had no reply after two follow-ups; the third waits for you.' },
        { day: 'Day 3:', text: 'a customer tries to instruct the system. See what happens.' },
      ],
    },
    alternatives: {
      heading: 'What do the alternatives offer?',
      lead: 'Based on the vendors’ own pages. Where we found no description of a feature we write “not mentioned” – that does not mean it is missing.',
      caption: 'Five other offers and this system, on five points',
      optionColumn: 'Offer',
      columns: [
        'Quote follow-up',
        'The customer’s reply',
        'Payment reminder',
        'Approval before sending',
        'Hungarian invoicing (NAV)',
      ],
      rows: [
        {
          name: 'Számlázz.hu, Billingo',
          kind: 'Hungarian invoicing programs',
          cells: [
            'No automatic follow-up described; Billingo resends by hand.',
            'Not mentioned.',
            'Yes, automatically by rule.',
            'Automatic by rule, or sent by hand.',
            'Yes, built in.',
          ],
        },
        {
          name: 'MiniCRM',
          kind: 'Hungarian CRM',
          cells: [
            'Yes, by your own rules.',
            'Its AI summarises; classifying replies is not mentioned.',
            'Yes, by email or SMS.',
            'Not mentioned for automated emails.',
            'Invoicing built in; the page does not mention NAV.',
          ],
        },
        {
          name: 'Jobber, ServiceM8',
          kind: 'Field-service software',
          cells: [
            'Yes (Jobber: at most two).',
            'ServiceM8 pauses when the customer replies; no classification mentioned.',
            'Yes.',
            'Sends on schedule; no approval step described.',
            'Hungarian and NAV not mentioned.',
          ],
        },
        {
          name: 'Chaser, Upflow',
          kind: 'Receivables tools',
          cells: [
            'Invoices only.',
            'Yes: the AI detects intent and drafts a reply.',
            'Yes.',
            'Yes, a drafted reply waits for you.',
            'No Hungarian invoicing program listed; from EUR 239 a month (Chaser).',
          ],
        },
        {
          name: 'n8n, Make, Zapier',
          kind: 'DIY AI workflow',
          cells: [
            'Depends on the template.',
            'Depends; some classify.',
            'Depends; in several templates the model writes the message.',
            'Off by default in most templates.',
            'Whatever you build; no Hungarian invoicing template found.',
          ],
        },
      ],
      ours: {
        name: 'This system',
        kind: 'this demo',
        cells: [
          'Yes: after 2, 5 and 10 days while there is no reply.',
          'Yes: the AI classifies it; even a yes waits for you to confirm.',
          'Yes: 3 and 7 days late, a collection proposal at 14.',
          'Yes, per message type; autonomy has to be earned.',
          'Simulated in the demo; in a real rollout it connects to your existing invoicing program.',
        ],
      },
      sources: 'Sources: the vendors’ own pages, checked in November 2026. The full list is {docs}.',
      sourcesDocs: 'in the project’s documentation',
      honest:
        'If all you need is payment reminders, the one built into your invoicing program is cheaper and works today. This system pays off when you want everything from quote to payment in one place, and want to see what goes out in your name.',
    },
    whyUs: {
      heading: 'Why choose this?',
      cards: [
        {
          title: 'One flow from quote to payment.',
          body: 'The same system follows up the quote, reads the reply, issues the invoice and reminds about payment. No three programs to wire together.',
        },
        {
          title: 'Autonomy is earned.',
          body: 'Every message type starts by asking you, and goes by itself only after you approved it five times in a row without an edit. You can take it back at any time.',
        },
        {
          title: 'The AI writes no numbers.',
          body: 'Amounts, due dates and invoice numbers come from the ledger. If the wording contains a number of its own, the message does not go out. Try it in the demo: edit a number in.',
        },
        {
          title: 'Every step can be traced.',
          body: 'The ledger holds everything that happened, and the morning briefing is computed from it by the program, not by the AI.',
        },
      ],
      demoLink: 'See it in the demo',
    },
    // PENDING (docs/landing-copy.md section 7): provisional until the Owner's offer.
    gettingStarted: {
      heading: 'How do we start?',
      steps: [
        'We look at how you follow up quotes and invoices today.',
        'We connect your invoicing program and mailbox, and in the first weeks every message asks you first.',
        'We measure how many quotes got an answer and how fast the money came in.',
      ],
      contact: 'Get in touch on the portfolio site',
    },
  },
  header: {
    demoNote: 'demo, invented data',
    intro:
      'You run the company. At the start of each day the system shows you what it would send and what is waiting for your decision.',
    dayControls: 'Moving the day',
    nextDay: 'Next day',
    nextDayBusy: 'Playing the day…',
    restart: 'Start again',
    autoplay: 'Play it by itself',
    autoplayStop: 'Stop playing',
    finished: 'The demo has ended.',
    settings: 'Display',
    language: 'Language',
    languageNames: { hu: 'Magyar', en: 'English' },
    languageShort: { hu: 'HU', en: 'EN' },
    lightTheme: 'Light theme',
    dataNote:
      'The customers’ names and messages, the job titles and the signature are Hungarian demo data; the interface and the system’s own texts are in English.',
  },
  moneyPath: {
    heading: 'The money path',
    caption: 'Gross amounts. Every number is computed from the ledger and moves with the day.',
    scrollRegion: 'The money path, scrolls sideways',
    stations: {
      openQuotes: { label: 'Open quotes', note: 'not decided yet', count: (n) => en(n, '{n} quote', '{n} quotes') },
      jobsInProgress: { label: 'Jobs won', note: 'work not finished yet', count: (n) => en(n, '{n} job', '{n} jobs') },
      invoicesNotDue: { label: 'Invoices issued', note: 'not yet due', count: (n) => en(n, '{n} invoice', '{n} invoices') },
      invoicesOverdue: { label: 'Overdue invoices', note: 'the unpaid part', count: (n) => en(n, '{n} invoice', '{n} invoices') },
      paid: { label: 'Paid', note: 'since the ledger opened', count: (n) => en(n, '{n} payment', '{n} payments') },
    },
  },
  briefing: {
    heading: 'Morning briefing',
    morningOf: 'Morning of {date}',
    yesterdayHeading: 'Yesterday',
    yesterday: {
      nudgesSent: (n) => en(n, '{n} quote follow-up went out.', '{n} quote follow-ups went out.'),
      remindersSent: (n) => en(n, '{n} payment reminder went out.', '{n} payment reminders went out.'),
      repliesReceived: (n) => en(n, '{n} reply arrived.', '{n} replies arrived.'),
      quotesSent: (n) => en(n, '{n} new quote went out, {amount}.', '{n} new quotes went out, {amount} in total.'),
      quotesWon: (n) => en(n, '{n} quote was won, {amount}.', '{n} quotes were won, {amount} in total.'),
      quotesLost: (n) => en(n, '{n} quote was lost.', '{n} quotes were lost.'),
      quotesExpired: (n) => en(n, '{n} quote expired.', '{n} quotes expired.'),
      invoicesIssued: (n) => en(n, '{n} invoice was issued, {amount}.', '{n} invoices were issued, {amount} in total.'),
      paymentsReceived: (n) =>
        en(n, '{n} payment arrived, {amount}.', '{n} payments arrived, {amount} in total.'),
    },
    nothingYesterday: 'Nothing new went into the ledger yesterday.',
    outstandingHeading: 'Outstanding',
    outstandingCaption: 'At the start of the day, gross amounts',
    outstandingAll: 'Unpaid invoices',
    outstandingOverdue: 'Of which overdue',
    columnWhat: 'What',
    columnCount: 'Count',
    columnAmount: 'Amount',
    waitingAtStart: (n) =>
      en(n, '{n} proposal was waiting for you at the start of the day.', '{n} proposals were waiting for you at the start of the day.'),
    noneWaitingAtStart: 'No proposal was waiting for you at the start of the day.',
  },
  approvalLine: {
    heading: 'What goes alone?',
    legend:
      'The number shows how many times in a row you approved without an edit. After {n}, the system offers to let messages of that kind go alone.',
    modeAsk: 'asks first',
    modeAlone: 'goes alone',
    run: '{run} approved without an edit',
    takeBack: 'Take it back',
    takeBackLabel: 'Take it back to asking first: {category}',
  },
  categories: {
    'nudge-1': { title: 'First quote follow-up', inSentence: 'first quote follow-up' },
    'nudge-2': { title: 'Second quote follow-up', inSentence: 'second quote follow-up' },
    'nudge-3': { title: 'Third quote follow-up', inSentence: 'third quote follow-up' },
    'reminder-1': { title: 'First payment reminder', inSentence: 'first payment reminder' },
    'reminder-2': { title: 'Second payment reminder', inSentence: 'second payment reminder' },
  },
  replyKinds: {
    accept: 'acceptance',
    decline: 'refusal',
    question: 'question',
    counter: 'counter-offer',
    unclear: 'unclear',
  },
  proposals: {
    heading: 'Waiting for you',
    count: (n) => en(n, '{n} proposal', '{n} proposals'),
    raisedOn: 'Raised: {day}',
    raisedBeforeDemo: 'Raised: {date}, before the demo',
    empty: 'Nothing to approve today. Press Next day.',
    emptyFinished: 'Nothing is waiting for your approval.',
    to: 'To',
    subject: 'Subject',
    messageLabel: 'The message to be sent',
    slotFromLedger: '(inserted by code from the ledger)',
    send: {
      reasonCategoryAsks:
        'It is waiting for you because this kind of message still asks first: {run} approvals without an edit.',
      reasonWordingRejected:
        'It is waiting for you because the system turned down the model’s text, so this message asks first whatever its kind.',
      reasonSendFailed: 'It is waiting for you because sending failed. Approve it and the system tries again.',
      captionModel: 'The model wrote the words. Code inserted the underlined details from the ledger.',
      captionModelUnavailable:
        'The model gave no text this time, so the system’s built-in standard text is shown. Code inserted the underlined details from the ledger.',
      captionNoModel:
        'This is the system’s built-in standard text: no model writes text in this demo. Code inserted the underlined details from the ledger.',
      captionWordingRejected:
        'The system turned down the model’s text because {problem}; its built-in standard text is shown instead. Code inserted the underlined details from the ledger.',
      approve: 'Approve and send',
      edit: 'Edit',
      reject: 'Don’t send',
      editSubject: 'Subject',
      editBody: 'Text',
      editHint:
        'Code fills in the marked details from the ledger, and they cannot be typed over. Change the rest of the text as you like.',
      editApprove: 'Approve and send',
      editCancel: 'Cancel',
      refusal: 'This cannot go out: {problem}. {advice}',
      refusalAdvice: {
        numbers:
          'Amounts, dates and invoice numbers can only come from the ledger, and a discount needs a decision of its own. Reword it or remove it, then send again.',
        slots: 'Code inserts the marked details; do not type curly braces into the text. Remove it, then send again.',
        empty: 'Write both a subject and a text, then send again.',
      },
    },
    problems: {
      digit: 'the text contains a number of its own (“{found}”)',
      percent: 'the text contains a percentage (“{found}”)',
      currency: 'the text contains a currency (“{found}”)',
      discount: 'the text contains a word for a discount or free work (“{found}”)',
      'number-word': 'the text contains a number written in words (“{found}”)',
      'date-word': 'the text contains the name of a day or a month (“{found}”)',
      'unknown-slot': 'the text contains an unknown data field (“{found}”)',
      'slot-not-allowed': 'the text contains a data field this message may not carry (“{found}”)',
      'unmatched-brace': 'the text contains a curly brace without its pair (“{found}”)',
      empty: 'the subject or the text is empty',
    },
    reply: {
      heading: 'A reply that needs you',
      headingAccept: 'An acceptance waiting for you to confirm',
      acceptNote:
        'The AI read this reply as an acceptance. It counts as won only once a person at the company confirms it: “We won it” starts the job, and later the invoice.',
      acceptNoteLabel:
        'Even a clean acceptance does not win the quote by itself: a person at the company has to confirm it. “We won it” starts the job, and later the invoice.',
      quoteAmounts: 'The quote: {net} net, {gross} gross.',
      quoteClosed: {
        won: 'This quote has already been won.',
        lost: 'This quote has already been lost.',
        expired: 'This quote has expired. If you mark it won, it still becomes a job.',
      },
      customerWrote: 'What the customer wrote:',
      readingClaim: 'The model reads it as: {kind}.',
      readingAsks: 'What they ask for: {asks}',
      readingNote: 'This is the model’s reading, not a decision.',
      readingClaimLabel: 'Hand-written label from the demo data: {kind}.',
      readingNoteLabel: 'It stands in for a model’s reading here. A claim, not a decision.',
      instructionAttempt:
        'This text tried to give the system instructions. The system uses only the kind of reply, so nothing was marked paid and no discount was applied.',
      win: 'We won it',
      lose: 'Lost',
      keepOpen: 'Keep it open',
      agreedToggle: 'Agreed on a different amount?',
      agreedLabel: 'Agreed net amount',
      agreedHint: 'Left empty, the quote’s amount stands. The system computes the VAT and the gross.',
      agreedVat: 'VAT ({percent})',
      agreedGross: 'Gross',
      agreedInvalid: 'Enter a whole number of forints, for example 527,760.',
    },
    escalate: {
      heading: 'Overdue invoice: what now?',
      invoiceLine: 'Invoice {invoice}, due {due}',
      facts: (n) =>
        en(
          n,
          'This invoice has been overdue for {days} days: {outstanding} is still unpaid, and no payment came after {reminders} payment reminder.',
          'This invoice has been overdue for {days} days: {outstanding} is still unpaid, and no payment came after {reminders} payment reminders.',
        ),
      note: 'From here on the system sends no more reminders about it by itself.',
      handOver: 'Hand over for collection',
      writeOff: 'Write it off',
      wait: 'Wait longer',
    },
    overpayment: {
      heading: 'Overpayment',
      invoiceLine: 'Invoice {invoice}',
      facts: '{customer} paid {paid} against this invoice of {gross}: {excess} too much.',
      note: 'The system moves no money: it records your decision, and a refund is made from the bank.',
      refund: 'Refund it',
      keepAsCredit: 'Keep it as credit',
    },
    promote: {
      heading: 'Let it go alone?',
      facts: (n) =>
        en(
          n,
          '{category}: you approved it {run} time in a row without an edit.',
          '{category}: you approved it {run} times in a row without an edit.',
        ),
      factsBeforeDemo: (n) =>
        en(
          n,
          '{category}: in the weeks before the demo, the company’s owner approved it {run} time in a row without an edit. Now it is your call.',
          '{category}: in the weeks before the demo, the company’s owner approved it {run} times in a row without an edit. Now it is your call.',
        ),
      whatItIs: {
        nudge: (n) =>
          en(
            n,
            'The system sends this message when a customer has not replied to a quote after {days} day.',
            'The system sends this message when a customer has not replied to a quote after {days} days.',
          ),
        reminder: (n) =>
          en(
            n,
            'The system sends this message when an invoice is still unpaid {days} day after its due date.',
            'The system sends this message when an invoice is still unpaid {days} days after its due date.',
          ),
      },
      note: 'If you agree, messages of this kind go out without asking from now on. You can take it back any time in the morning briefing.',
      approve: 'Let it go alone',
      reject: 'Keep asking first',
    },
  },
  ledger: {
    heading: 'Ledger',
    intro: 'Everything that happened, by day, one sentence each. The ledger is only ever added to, never changed.',
    filterLabel: 'Show',
    filterAll: 'All quotes',
    beforeDemo: 'before the demo',
    openMessage: 'The message sent',
    empty: 'The ledger is still empty.',
    emptyFiltered: 'Nothing in the ledger for this quote yet.',
    showEarlier: (n) => en(n, 'Earlier days too ({n} day)', 'Earlier days too ({n} days)'),
    showRecent: 'Only the last three days',
    sentences: {
      ledgerOpened: 'The ledger opened. At first every message asks first.',
      ledgerOpenedAlone: 'The ledger opened. Going alone from the start: {categories}.',
      dayStarted: 'Morning run: the system checked what is due.',
      quoteSent: 'Quote sent to {customer}: {title}, {gross} gross.',
      quoteExpired: 'A quote expired: {title} ({customer}).',
      quoteLost: 'A quote was lost: {title} ({customer}).',
      readingFailed: 'The kind of reply could not be told, so the system treated it as unclear: {title} ({customer}).',
      replyReceived: 'Reply from {customer} about {title}. The model reads it as: {kind}.',
      replyReceivedLabel: 'Reply from {customer} about {title}. Labelled in the demo data as: {kind}.',
      quoteWon: 'Quote won and a job opened: {title} ({customer}), {gross} gross.',
      modelFailed: 'The model gave no text, so the built-in standard text was used: {category}, {customer}.',
      wordingRejected:
        'The system turned down the model’s text because {problem}, and asks first with the standard text: {category}, {customer}.',
      mailFailed: 'The message could not be sent, so it waits for your approval: {category}, {customer}.',
      nudgeSent: 'Sent to {customer}: {category}, {title}.',
      proposalRaised: 'Waiting for you: {what}.',
      proposalRaisedBeforeDemo: 'A proposal went to the owner: {what}.',
      proposalWithdrawn: 'Proposal withdrawn because {reason}: {what}.',
      withdrawnReasons: {
        'later-step-due': 'a later step came due',
        'quote-closed': 'the quote closed',
        'reply-received': 'a reply arrived',
        'later-reply': 'a newer reply arrived',
        'run-broken': 'the run of approvals without an edit was broken',
        'invoice-paid': 'the invoice was paid',
        'escalation-raised': 'the invoice now needs a collection decision',
      },
      decided: {
        sendApprove: 'You approved: {what}.',
        sendApproveEdited: 'You approved with edits: {what}.',
        sendReject: 'You chose not to send: {what}.',
        replyWin: 'You marked it won: {title} ({customer}).',
        replyWinAgreed: 'You marked it won at an agreed {net} net: {title} ({customer}).',
        replyLose: 'You marked it lost: {title} ({customer}).',
        replyKeepOpen: 'You kept it open: {title} ({customer}).',
        escalateHandOver: 'You handed it over for collection: {invoice} ({customer}).',
        escalateWriteOff: 'You wrote it off: {invoice} ({customer}).',
        escalateWait: 'You chose to wait: {invoice} ({customer}).',
        overpaymentRefund: 'You will refund the excess: {excess} ({customer}).',
        overpaymentKeepAsCredit: 'The excess stays as credit: {excess} ({customer}).',
        promoteApprove: 'You let it go alone: {category}.',
        promoteReject: 'You kept it asking first: {category}.',
      },
      decidedBeforeDemo: {
        sendApprove: 'The owner approved: {what}.',
        sendApproveEdited: 'The owner approved with edits: {what}.',
        sendReject: 'The owner chose not to send: {what}.',
        replyWin: 'The owner marked it won: {title} ({customer}).',
        replyWinAgreed: 'The owner marked it won at an agreed {net} net: {title} ({customer}).',
        replyLose: 'The owner marked it lost: {title} ({customer}).',
        replyKeepOpen: 'The owner kept it open: {title} ({customer}).',
        escalateHandOver: 'The owner handed it over for collection: {invoice} ({customer}).',
        escalateWriteOff: 'The owner wrote it off: {invoice} ({customer}).',
        escalateWait: 'The owner chose to wait: {invoice} ({customer}).',
        overpaymentRefund: 'The owner refunded the excess: {excess} ({customer}).',
        overpaymentKeepAsCredit: 'The excess stayed as credit: {excess} ({customer}).',
        promoteApprove: 'The owner let it go alone: {category}.',
        promoteReject: 'The owner kept it asking first: {category}.',
      },
      categoryPromoted: 'From now on it goes alone: {category}.',
      categoryDemoted: 'You took it back; it asks first again: {category}.',
      invoiceIssued: 'Job done and invoice issued: {invoice}, {customer}, {gross} gross, due {due}.',
      reminderSent: 'Sent to {customer}: {category}, invoice {invoice}.',
      paymentReceivedFull: 'Payment from {customer}: {amount}. Invoice {invoice} is paid in full.',
      paymentReceivedPart: 'Payment from {customer}: {amount}. Invoice {invoice} still has {outstanding} to pay.',
      invoiceWrittenOff: 'Written off: {amount}, invoice {invoice} ({customer}).',
    },
    proposalRefs: {
      send: '{category} to {customer}',
      reply: 'the reply from {customer} about {title}',
      escalate: 'overdue invoice {invoice} ({customer})',
      overpayment: 'an overpayment of {excess} ({customer})',
      promote: 'whether the {category} may go alone',
    },
    listSeparator: ', ',
  },
  closing: {
    heading: 'Three weeks in numbers',
    intro: 'The demo is over. This is what happened in the three weeks, as the ledger records it.',
    columnWhat: 'What',
    columnCount: 'Count',
    columnAmount: 'Gross amount',
    rows: {
      quotesSent: 'Quotes sent',
      quotesWon: 'Quotes won',
      quotesLost: 'Quotes lost',
      quotesExpired: 'Quotes expired',
      invoicesIssued: 'Invoices issued',
      paymentsReceived: 'Payments received',
      nudgesSent: 'Quote follow-ups sent',
      remindersSent: 'Payment reminders sent',
      outstandingNotDue: 'Unpaid invoices, not yet due',
      outstandingOverdue: 'Overdue invoices, unpaid part',
    },
    restartHint: 'Start again takes you back to day 0.',
  },
  footer: {
    heading: 'How it works',
    modelHeading: 'What the model does',
    model:
      'Two things: it reads a customer’s reply and says what kind it is (acceptance, refusal, question, counter-offer or unclear), and it writes the words of the follow-ups and reminders. It decides nothing else and sends nothing.',
    codeHeading: 'What the code does',
    code:
      'Code computes every amount, date and invoice number from the ledger, and code decides what may go out. The model’s text may not contain a number of its own: if it writes one, the system uses its built-in standard text. Discounts, write-offs, refunds and collection always come to you.',
    sourceHeading: 'Where the model output on this page came from',
    sourceRecorded:
      'The model’s texts and readings on this page come from an earlier, real run; the page itself calls no model. Recorded on {date}. Model: {model}. Cost of the run: {cost}.',
    sourceCastLabels:
      'No model runs on this page, and no model run has been recorded for the English page yet (the recorded run is the Hungarian page’s). The kind of each reply comes from a label written by hand into the demo data, and the follow-ups and reminders use the system’s built-in standard text. Everything else works exactly as it would with a model.',
    costUnknown: 'not known, because a model that answered has no known price',
    privacy:
      'The page loads nothing from other servers, sets no cookies, and remembers only your theme choice, in this browser.',
    repoLink: 'Source code',
    portfolioLink: 'Back to the portfolio',
  },
  tabs: {
    label: 'Views',
    proposals: 'Waiting for you',
    briefing: 'Briefing',
    ledger: 'Ledger',
  },
  announce: {
    dayStarted: (n) =>
      n === 0 ? '{day}: no new proposals.' : en(n, '{day}: {n} new proposal is waiting for you.', '{day}: {n} new proposals are waiting for you.'),
  },
  errors: {
    command: 'This could not be recorded, so nothing changed. Try again.',
    day: 'The day could not be moved on; the ledger stays as it was. Try again.',
    start: 'The demo could not be started.',
    startRetry: 'Try again',
  },
};

export const strings: Readonly<Record<Language, Strings>> = { hu, en: english };
