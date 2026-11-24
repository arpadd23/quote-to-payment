// Where the page gets its Model, and what it says about it: src/model's demoModel(language),
// which replays the committed recording for the page's language when there is a usable one
// and is the Cast-labels stand-in otherwise. The page codes against the small shape below,
// which is what demoModel returns as far as the page needs it.

import type { Language, Model } from '../core/index';
import { COMMITTED_RECORDINGS, demoModel } from '../model/index';
import type { ModelOutputSource } from './model';

/** demoModel(language) from src/model, as far as the page reads it. */
export interface DemoModelChoice {
  model: Model;
  source:
    | { kind: 'cast-labels' }
    | {
        kind: 'recorded';
        meta: { recordedOn: string; models: { reading: string; wording: string }; costUsd: number | null };
      };
}

export interface PageModelChoice {
  model: Model;
  source: ModelOutputSource;
}

export function pageChoice(choice: DemoModelChoice): PageModelChoice {
  if (choice.source.kind === 'cast-labels') return { model: choice.model, source: { kind: 'cast-labels' } };
  const { recordedOn, models, costUsd } = choice.source.meta;
  const model = models.reading === models.wording ? models.reading : `${models.reading}, ${models.wording}`;
  return { model: choice.model, source: { kind: 'recorded', recordedOn, model, costUsd } };
}

/**
 * The Model the demo runs on. A fresh one per run, so a recording replays from its start.
 * `recordings` is for tests; the page uses the recordings committed to the build.
 */
export function chooseModel(lang: Language, recordings: Readonly<Record<string, unknown>> = COMMITTED_RECORDINGS): PageModelChoice {
  return pageChoice(demoModel(lang, recordings));
}
