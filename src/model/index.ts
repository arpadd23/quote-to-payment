/// <reference types="vite/client" />
// The page's entry into src/model: which Model the demo runs on, and where its output came
// from. Everything the page reaches from here is browser-safe (index.test.ts scans it); the
// transports and the run logic are for the record script and are not exported.

import { CAST_LABELS_SOURCE, castLabels } from '../demo/cast-labels';
import { PROMPT_VERSION } from './prompts';
import { parseRecording, recordedModel } from './recorded';
import type { Recording, RecordingMeta } from './recorded';
import type { Language, Model } from './types';

export type { Recording, RecordingMeta } from './recorded';
export { CAST_LABELS_SOURCE } from '../demo/cast-labels';

/**
 * The recording files in the build, imported statically so the page stays a static bundle.
 * A file that does not exist is simply absent here, never a build error; hu.json is
 * committed (empty, with meta.source "none", until the first real run).
 */
export const COMMITTED_RECORDINGS: Readonly<Record<string, unknown>> = import.meta.glob(['./recorded/hu.json', './recorded/en.json'], {
  eager: true,
  import: 'default',
});

/** Where the demo's Readings and Wordings come from, for the page to say so plainly. */
export type DemoModelSource =
  /** Recorded from a real model run; `meta` names the models, date, transport, tokens and cost. */
  | { kind: 'recorded'; meta: RecordingMeta }
  /** No usable recording: the Cast's own labels answer Readings, and every Wording is the standard one. */
  | { kind: typeof CAST_LABELS_SOURCE };

/** A recording the page may replay for this language: real, for this language, made with the current prompts. */
export function usableRecording(value: unknown, language: Language): Recording | undefined {
  let recording: Recording;
  try {
    recording = parseRecording(value);
  } catch {
    return undefined;
  }
  const { meta } = recording;
  if (meta.source !== 'recorded' || meta.language !== language || meta.promptVersion !== PROMPT_VERSION) return undefined;
  return recording;
}

export function demoModel(
  language: Language,
  recordings: Readonly<Record<string, unknown>> = COMMITTED_RECORDINGS,
): { model: Model; source: DemoModelSource } {
  const recording = usableRecording(recordings[`./recorded/${language}.json`], language);
  if (recording === undefined) return { model: castLabels(), source: { kind: CAST_LABELS_SOURCE } };
  return { model: recordedModel(recording), source: { kind: 'recorded', meta: recording.meta } };
}
