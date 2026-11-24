// The words src/model shares between its files. The Model port itself is the core's.

import type { Language, MessagePurpose, Model, Reading, ReplyKind, SlotName, Wording, WordingProblem, WordingRequest } from '../core/index';

export type { Language, MessagePurpose, Model, Reading, ReplyKind, SlotName, Wording, WordingProblem, WordingRequest };

/** What the engine hands the Model port for a Reading. */
export type ReadingInputLike = Parameters<Model['read']>[0];

/** Token counts as the Messages API reports them. */
export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
}

export const NO_USAGE: Usage = { inputTokens: 0, outputTokens: 0, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 };

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheCreationInputTokens: a.cacheCreationInputTokens + b.cacheCreationInputTokens,
    cacheReadInputTokens: a.cacheReadInputTokens + b.cacheReadInputTokens,
  };
}

/** How hard the model thinks. Opus 5.5 defaults to medium, so it is always sent explicitly. */
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
