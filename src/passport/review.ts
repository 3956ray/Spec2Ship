import type { Execution } from './model.ts';

export function checkAuthorization(execution: Execution) {
  const { grant, submitted } = execution;
  if (!grant) return 'unknown';

  const matches =
    grant.owner === execution.owner &&
    grant.delegate === execution.executor &&
    grant.recipient === submitted.recipient &&
    grant.asset === submitted.asset &&
    submitted.amount <= grant.remainingAllowance;
  return matches ? 'within_observed_grant' : 'outside_observed_grant';
}

export function assessFulfillment(execution: Execution, asOf: number, attempts: number) {
  const { task } = execution;
  if (!task) return { status: 'pending', reason: 'missing_accepted_instruction' } as const;
  if (
    task.owner !== execution.owner ||
    task.executor !== execution.executor ||
    task.acceptedHeight > execution.height
  ) {
    return { status: 'pending', reason: 'task_attribution_mismatch' } as const;
  }
  if (attempts > 1)
    return { status: 'pending', reason: 'multiple_attempts_require_reconciliation' } as const;
  if (execution.receipt === 'unconfirmed')
    return { status: 'pending', reason: 'receipt_not_final' } as const;

  const { terms, deadlineHeight } = task;
  const failureConfirmed =
    task.failureFinding !== undefined &&
    task.failureFinding.height > deadlineHeight &&
    task.failureFinding.height <= asOf;
  if (
    execution.receipt === 'settled' &&
    execution.height <= deadlineHeight &&
    execution.received.recipient === terms.recipient &&
    execution.received.asset === terms.asset &&
    execution.received.amount === terms.amount
  ) {
    if (failureConfirmed) return { status: 'pending', reason: 'conflicting_evidence' } as const;
    return { status: 'completed', reason: 'matched_accepted_instruction' } as const;
  }

  if (asOf <= deadlineHeight) return { status: 'pending', reason: 'deadline_not_closed' } as const;
  if (failureConfirmed) {
    return { status: 'failed', reason: 'attributable_failure_confirmed' } as const;
  }
  return { status: 'pending', reason: 'missing_attribution_or_final_reconciliation' } as const;
}
