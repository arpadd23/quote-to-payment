// The Approval line beyond counting: raising a promote Proposal when a Category has earned
// it, the Decisions on it, and demotion (ADR 0003). The run itself is counted in the fold
// (ledger.ts), because it follows from send Decisions alone.

import { isCategory } from './cadence';
import { raiseProposal } from './context';
import type { Core } from './context';
import type { Category, Decision, Proposal } from './types';

/** Call after recording a Decision that may have completed a Category's run. */
export function raisePromotionIfEarned(core: Core, category: Category): void {
  const { state, rules } = core;
  if (state.mode[category] !== 'ask' || state.cleanRun[category] < rules.cleanApprovalsToPromote) return;
  // One question at a time: further clean approvals while it waits do not ask again.
  for (const proposal of state.proposals.values()) {
    if (proposal.kind === 'promote' && proposal.category === category && proposal.status === 'waiting') return;
  }
  raiseProposal(core, { kind: 'promote', category });
}

/**
 * Call after recording a send Decision that set the Category's run to zero. A promote
 * Proposal rests on the run; once an edit or a rejection has broken it, approving the
 * Proposal would trust the Category on evidence that no longer holds.
 */
export function withdrawPromotionIfRunBroken(core: Core, category: Category): void {
  const { state } = core;
  if (state.cleanRun[category] !== 0) return;
  for (const proposal of state.proposals.values()) {
    if (proposal.kind === 'promote' && proposal.category === category && proposal.status === 'waiting') {
      core.append({ type: 'proposal-withdrawn', day: state.day, proposalId: proposal.id, reason: 'run-broken' });
    }
  }
}

/**
 * The Approver can take back what a Category was trusted with at any time (ADR 0003).
 * There is never a waiting promote Proposal to withdraw here: one is raised only while its
 * Category asks, and only its own approval moves the Category to alone.
 */
export async function demote(core: Core, category: Category): Promise<void> {
  if (!isCategory(category)) throw new Error(`${String(category)} is not a Category`);
  if (core.state.mode[category] === 'ask') throw new Error(`Category ${category} already asks`);
  core.append({ type: 'category-demoted', day: core.state.day, category });
}

export async function decidePromote(
  core: Core,
  proposal: Extract<Proposal, { kind: 'promote' }>,
  decision: Extract<Decision, { kind: 'promote' }>,
): Promise<void> {
  const { state } = core;
  core.append({ type: 'proposal-decided', day: state.day, proposalId: proposal.id, decision });
  if (decision.verdict === 'approve') {
    core.append({ type: 'category-promoted', day: state.day, category: proposal.category });
  }
}
