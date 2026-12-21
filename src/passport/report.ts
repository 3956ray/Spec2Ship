import { isDeepStrictEqual } from 'node:util';
import type { AddressBinding, Execution, Snapshot, Subject } from './model.ts';
import { assessFulfillment, checkAuthorization } from './review.ts';

function coversExecution(binding: AddressBinding, execution: Execution) {
  return (
    binding.address === execution.executor &&
    binding.fromHeight <= execution.height &&
    (binding.untilHeight === undefined || execution.height < binding.untilHeight)
  );
}

function indexExecutions(snapshot: Snapshot) {
  const byId = new Map<string, Execution>();
  const attempts = new Map<string, number>();
  for (const execution of snapshot.executions) {
    if (execution.height > snapshot.throughHeight) continue;
    const previous = byId.get(execution.id);
    if (previous) {
      if (!isDeepStrictEqual(previous, execution))
        throw new Error('Conflicting execution records: ' + execution.id);
      continue;
    }
    byId.set(execution.id, execution);
    if (execution.task) {
      const id = execution.task.id;
      attempts.set(id, (attempts.get(id) ?? 0) + 1);
    }
  }

  const executions = [...byId.values()].sort(
    (a, b) => a.height - b.height || a.id.localeCompare(b.id, 'en'),
  );
  return { executions, attempts };
}

export function buildPassport(snapshot: Snapshot, subject: Subject) {
  const known = subject.kind === 'address' ? snapshot.addresses : snapshot.identities;
  if (!known.includes(subject.value)) throw new Error('Subject is outside the selected snapshot');

  const bindings =
    subject.kind === 'me-id'
      ? snapshot.bindings.filter(
          (b) => b.identity === subject.value && b.fromHeight <= snapshot.throughHeight,
        )
      : [];

  const { executions, attempts } = indexExecutions(snapshot);
  const observations = [];
  for (const execution of executions) {
    const binding = bindings.find((b) => coversExecution(b, execution));
    if (subject.kind === 'address' && execution.executor !== subject.value) continue;
    if (subject.kind === 'me-id') {
      if (!binding) continue;
      const conflict = snapshot.bindings.some(
        (b) => b.identity !== subject.value && coversExecution(b, execution),
      );
      if (conflict) throw new Error('Conflicting identity bindings at execution: ' + execution.id);
    }
    const task = execution.task;
    const finding = task?.failureFinding;
    const visibleFinding = finding && finding.height <= snapshot.throughHeight ? finding : undefined;
    observations.push({
      ...execution,
      // A later finding cannot explain an earlier snapshot.
      task: task && { ...task, failureFinding: visibleFinding },
      bindingSource: binding?.source,
      authorization: checkAuthorization(execution),
      fulfillment: assessFulfillment(
        execution,
        snapshot.throughHeight,
        task ? attempts.get(task.id)! : 0,
      ),
    });
  }
  const completed = observations.filter((item) => item.fulfillment.status === 'completed').length;
  const failed = observations.filter((item) => item.fulfillment.status === 'failed').length;
  return {
    schemaVersion: 1,
    ruleVersion: 'delegated-transfer/1',
    subject,
    dataset: snapshot.label,
    network: snapshot.network,
    throughHeight: snapshot.throughHeight,
    bindings,
    observations,
    summary: {
      completedTasks: completed,
      attributableFailures: failed,
      eligibleTasks: completed + failed,
      pendingObservations: observations.length - completed - failed,
      grade: 'unrated',
      gradeReason: 'sample_only_no_complete_task_register',
    },
  };
}
