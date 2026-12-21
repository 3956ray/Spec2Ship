import assert from 'node:assert/strict';
import test from 'node:test';
import {executionGrade, gradeCounts, gradeLabel} from '../src/passport/execution-grade.mjs';

const cutoff = Date.UTC(2026, 11, 11);
function tasks(count, successes, groups = 3) {
  return Array.from({length:count}, (_, index) => ({
    key: 'task-' + index, due:cutoff, knownAt:cutoff, clientGroup:'client-' + index % groups,
    outcome:index < successes ? 'on-time' : 'attributable-failure'
  }));
}
function review(tasks, security = 'reviewed') {
  return executionGrade({cutoff, security, register:{complete:true, tasks}});
}

test('pilot grades use exact ratios and independently controlled clients', () => {
  for (const [size, passed, expected] of [[20,19,'A'],[20,18,'B'],[10,8,'B'],[10,7,'C'],[9,9,'NR']]) {
    assert.equal(review(tasks(size, passed)).grade, expected);
  }
  assert.equal(review(tasks(30,30,2)).grade, 'NR');
  const missing = tasks(12,12);
  delete missing[0].clientGroup;
  assert.equal(review(missing).grade, 'NR');
});
test('incomplete evidence stays unknown and security findings take precedence', () => {
  const absent = executionGrade({cutoff});
  assert.equal(absent.rate, null);
  assert.match(gradeCounts(absent), /未知/);
  assert.match(gradeLabel(absent), /NR/);
  assert.equal(executionGrade({cutoff,security:'open-severe'}).grade,'暂停');
  assert.equal(review(tasks(20,20), 'resolved-within-90d').grade,'C');
  assert.equal(review(tasks(20,20), 'unknown').grade,'NR');
  assert.equal(gradeLabel(review(tasks(20,20))), 'A');
});
test('observation cutoff, exemptions and unique task identities control the denominator', () => {
  const records = tasks(12,12);
  records[0].due -= 90 * 86400000;
  records[1].outcome = 'cancelled';
  assert.equal(review(records).eligible, 10);
  records[2].knownAt += 1;
  assert.equal(review(records).grade, 'NR');
  records[3].outcome = 'disputed';
  assert.equal(review(records).eligible, 8);
  assert.throws(() => review([records[0],records[0]]), /duplicate/);
});
