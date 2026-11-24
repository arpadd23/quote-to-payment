// NOT A MODEL. This stands in for the Model port until real recorded model output exists
// (slice 5). It answers a Reading with the label the Cast's author wrote next to each Reply,
// which is the answer the model will be measured against, so a demo running on it shows the
// engine working with a perfect reader. It must never be presented as model output: the page
// shows CAST_LABELS_SOURCE to say which source the Readings come from.

import type { Model } from '../core/index';
import { cast as defaultCast } from './cast';
import type { Cast, ReplyKind } from './cast';

/** Tells the page that Readings are the Cast's own labels and that no Wording comes from a model. */
export const CAST_LABELS_SOURCE = 'cast-labels';

export function castLabels(theCast: Cast = defaultCast): Model {
  const labels = new Map<string, ReplyKind>();
  for (const quote of theCast.quotes) {
    for (const reply of quote.replies) {
      const known = labels.get(reply.text);
      // One text, two labels would make the Reading depend on which Quote came first.
      if (known !== undefined && known !== reply.kind) {
        throw new Error(`The Cast labels the same Reply text as both ${known} and ${reply.kind}`);
      }
      labels.set(reply.text, reply.kind);
    }
  }
  return {
    async read({ replyText }) {
      const kind = labels.get(replyText);
      // Guessing would make this look like a reader. Failing lets the engine do what it does
      // for any failed Reading: treat the Reply as unclear and ask the Approver.
      if (kind === undefined) throw new Error('castLabels knows only the Replies written in the Cast');
      return { kind, asks: '' };
    },
    async word() {
      // No Wording of its own, so every message uses the core's standard Wording.
      throw new Error('castLabels writes no Wordings');
    },
  };
}
