// The Wordings the core falls back on when the Model fails or its Wording is rejected.
// The customer's name and the job title go in as given, never inflected: each sits where
// Hungarian needs no suffix (after a colon, before a dash, alone in a salutation). They
// carry no number of their own, and the Number guard allows every word of the name and
// the title wherever it appears, so they pass whatever the customer is called (tested in
// wording-guard.test.ts with digits and number words in both). A Reminder neither
// threatens nor mentions interest, fees or legal steps (version 1 charges none of them).

import type { Wording, WordingRequest } from './types';

type NudgeStep = 1 | 2 | 3;
type ReminderStep = 1 | 2;

// Spelled as a char code so the source holds no escape sequences (a house rule for generated files).
const LINE_BREAK = String.fromCharCode(10);

interface Text {
  subject: string;
  opening: string;
}

const HU_NUDGES: Record<NudgeStep, Text> = {
  1: {
    subject: 'Megérkezett az ajánlatunk?',
    opening:
      'Néhány napja elküldtük Önnek ajánlatunkat. Szeretnénk megkérdezni, hogy megérkezett-e, ' +
      'és van-e vele kapcsolatban kérdése.',
  },
  2: {
    subject: 'Érdeklődés ajánlatunkkal kapcsolatban',
    opening:
      'Szeretnénk érdeklődni, sikerült-e átnéznie ajánlatunkat. Ha valamelyik részlete nem egyértelmű, ' +
      'vagy másképp képzeli el a munkát, szívesen átbeszéljük.',
  },
  3: {
    subject: 'Aktuális még az ajánlatunk?',
    opening:
      'Ezúttal utoljára jelentkezünk ajánlatunkkal kapcsolatban. Ha a munka már nem aktuális, egy rövid ' +
      'válasz is sokat segít, hogy lezárhassuk. Ha továbbra is érdekli, örömmel egyeztetünk a részletekről.',
  },
};

const EN_NUDGES: Record<NudgeStep, Text> = {
  1: {
    subject: 'Did our quote arrive?',
    opening:
      'A few days ago we sent you our quote. We would like to check that it arrived and whether you ' +
      'have any questions about it.',
  },
  2: {
    subject: 'Following up on our quote',
    opening:
      'We wanted to ask whether you have had a chance to look at our quote. If any detail is unclear, ' +
      'or you picture the job differently, we would be glad to talk it through.',
  },
  3: {
    subject: 'Is our quote still of interest?',
    opening:
      'This is our last follow-up about our quote. If the job is no longer needed, a short reply would ' +
      'help us close it. If you are still interested, we would be happy to go through the details with you.',
  },
};

interface ReminderText extends Text {
  closing: string;
  thanks: string;
}

// Step two does not claim an earlier Reminder went out: catch-up or a rejection may have
// skipped step one.
const HU_REMINDERS: Record<ReminderStep, ReminderText> = {
  1: {
    subject: 'Fizetési emlékeztető: {invoiceNumber}',
    opening:
      'Lehet, hogy elkerülte a figyelmét: az alábbi számlánk fizetési határideje {daysOverdue} napja lejárt, ' +
      'és a teljes összeg még nem érkezett meg hozzánk.',
    closing:
      'Ha időközben már rendezte, kérjük, tekintse tárgytalannak ezt a levelet. Ha kérdése van a számlával ' +
      'kapcsolatban, egyszerűen válaszoljon erre a levélre.',
    thanks: 'Köszönjük!',
  },
  2: {
    subject: 'Lejárt számla: {invoiceNumber}',
    opening:
      'Az alábbi számlánk fizetési határideje {daysOverdue} napja lejárt, és a fennálló összeg még nem ' +
      'érkezett meg hozzánk. Kérjük, rendezze mielőbb, vagy írja meg, mikorra várhatjuk az utalást.',
    closing:
      'Ha időközben már rendezte, kérjük, tekintse tárgytalannak ezt a levelet. Ha valami akadályozza a ' +
      'fizetést, válaszoljon erre a levélre, és egyeztetünk.',
    thanks: 'Köszönjük együttműködését!',
  },
};

const EN_REMINDERS: Record<ReminderStep, ReminderText> = {
  1: {
    subject: 'Payment reminder: {invoiceNumber}',
    opening:
      'This may have slipped your attention: the invoice below is past its due date, and the full amount ' +
      'has not reached us yet.',
    closing:
      'If you have paid in the meantime, please disregard this email. If you have any questions about the ' +
      'invoice, simply reply to this email.',
    thanks: 'Thank you.',
  },
  2: {
    subject: 'Overdue invoice: {invoiceNumber}',
    opening:
      'The invoice below is past its due date, and the outstanding amount has not reached us yet. Please ' +
      'settle it as soon as you can, or let us know when we can expect the payment.',
    closing:
      'If you have paid in the meantime, please disregard this email. If something is holding the payment ' +
      'up, reply to this email and we will talk it through.',
    thanks: 'Thank you for your cooperation.',
  },
};

export function standardWording(request: WordingRequest): Wording {
  const step = request.step;
  if (request.purpose === 'nudge') {
    if (step !== 1 && step !== 2 && step !== 3) throw new Error(`No standard Wording for Nudge step ${step}`);
    return standardNudge(request, step);
  }
  if (step !== 1 && step !== 2) throw new Error(`No standard Wording for Reminder step ${step}`);
  return standardReminder(request, step);
}

function standardNudge(request: WordingRequest, step: NudgeStep): Wording {
  const { name, kind } = request.customer;
  const title = request.jobTitle;

  if (request.language === 'hu') {
    const text = HU_NUDGES[step];
    const lines = [
      kind === 'person' ? `Tisztelt ${name}!` : 'Tisztelt Hölgyem/Uram!',
      '',
      text.opening,
      '',
      ...(kind === 'company' ? [`Ajánlatkérő: ${name}`] : []),
      `Munka: ${title}`,
      'Ajánlat kelte: {quoteDate}',
      'Bruttó összeg: {grossAmount}',
      '',
      'Ha szeretne valamit pontosítani vagy módosítani, egyszerűen válaszoljon erre a levélre.',
      '',
      'Köszönjük, és várjuk válaszát.',
    ];
    return { subject: `${text.subject} – ${title}`, body: lines.join(LINE_BREAK) };
  }

  const text = EN_NUDGES[step];
  const lines = [
    kind === 'person' ? `Dear ${name},` : `Dear ${name} team,`,
    '',
    text.opening,
    '',
    `Job: ${title}`,
    'Quote date: {quoteDate}',
    'Gross amount: {grossAmount}',
    '',
    'If you would like to clarify or change anything, simply reply to this email.',
    '',
    'Thank you, and we look forward to hearing from you.',
  ];
  return { subject: `${text.subject} – ${title}`, body: lines.join(LINE_BREAK) };
}

function standardReminder(request: WordingRequest, step: ReminderStep): Wording {
  const { name, kind } = request.customer;
  const title = request.jobTitle;

  if (request.language === 'hu') {
    const text = HU_REMINDERS[step];
    const lines = [
      kind === 'person' ? `Tisztelt ${name}!` : 'Tisztelt Hölgyem/Uram!',
      '',
      text.opening,
      '',
      ...(kind === 'company' ? [`Megrendelő: ${name}`] : []),
      'Számlaszám: {invoiceNumber}',
      `Munka: ${title}`,
      'Fizetési határidő: {dueDate}',
      'Bruttó összeg: {grossAmount}',
      'Még fizetendő: {outstandingAmount}',
      '',
      text.closing,
      '',
      text.thanks,
    ];
    return { subject: `${text.subject} – ${title}`, body: lines.join(LINE_BREAK) };
  }

  const text = EN_REMINDERS[step];
  const lines = [
    kind === 'person' ? `Dear ${name},` : `Dear ${name} team,`,
    '',
    text.opening,
    '',
    'Invoice number: {invoiceNumber}',
    `Job: ${title}`,
    'Due date: {dueDate}',
    'Days overdue: {daysOverdue}',
    'Gross amount: {grossAmount}',
    'Amount outstanding: {outstandingAmount}',
    '',
    text.closing,
    '',
    text.thanks,
  ];
  return { subject: `${text.subject} – ${title}`, body: lines.join(LINE_BREAK) };
}
