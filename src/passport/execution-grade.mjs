// Input is a reviewed register for one subject, network, task type and value band.
// Times are UTC epoch milliseconds. The caller supplies the evidence snapshot as of cutoff.
export const gradePolicy = Object.freeze({version: 'mandate-performance/1.0-pilot', days: 90,
  minTasks: 10, minClients: 3, gradeA: 95, gradeB: 80});

export function executionGrade({cutoff, register, security = 'unknown'}) {
  if (!Number.isSafeInteger(cutoff) || !['unknown','reviewed','open-severe','resolved-within-90d'].includes(security)) {
    throw Error('Invalid assessment scope');
  }
  const result = {policy: gradePolicy.version, grade: 'NR', eligible: null, onTime: null,
    independentClients: null, rate: null, reason: '缺少已核全的同类任务清册'};
  if (security === 'open-severe') return {...result, grade:'暂停', reason:'已证实的严重越权尚未处置'};
  if (register?.complete !== true) return result;
  const seen = new Set();
  const clients = new Set();
  let eligible = 0;
  let onTime = 0;
  let unresolved = false;
  for (const task of register.tasks) {
    if (!task.key || seen.has(task.key)) throw Error('Missing or duplicate issuer/task key');
    seen.add(task.key);
    if (!Number.isSafeInteger(task.due) || !Number.isSafeInteger(task.knownAt)) throw Error('Missing evidence time');
    if (task.due > cutoff || task.due <= cutoff - gradePolicy.days * 86400000) continue;
    if (task.knownAt > cutoff || task.outcome === 'disputed' || task.outcome === 'unknown') { unresolved = true; continue; }
    if (['cancelled','external','self-dealing','not-accepted'].includes(task.outcome)) continue;
    if (!['on-time','attributable-failure'].includes(task.outcome)) throw Error('Unknown task outcome');
    if (!task.clientGroup) { unresolved = true; continue; }
    clients.add(task.clientGroup);
    eligible++;
    if (task.outcome === 'on-time') onTime++;
  }
  Object.assign(result, {eligible, onTime, independentClients:clients.size, rate:eligible ? onTime/eligible : null});
  if (unresolved || security === 'unknown') return {...result, reason:'任务归责、截止日证据或安全复核尚未完成'};
  if (eligible < gradePolicy.minTasks || clients.size < gradePolicy.minClients) return {...result, reason:'可评价任务或独立委托方数量不足'};
  const grade = onTime * 100 >= gradePolicy.gradeA * eligible ? 'A' : onTime * 100 >= gradePolicy.gradeB * eligible ? 'B' : 'C';
  return {...result, grade: security === 'resolved-within-90d' ? 'C' : grade,
    reason: security === 'resolved-within-90d' ? '严重事件处置后 90 天内最高 C' : '按已核实同类任务的按期履约率分档'};
}

export function gradeLabel(assessment) {
  return assessment.grade === 'NR' ? 'NR（待评级）' : assessment.grade;
}

export function gradeCounts({eligible, independentClients, rate}) {
  if (eligible === null) return '可评价任务数、独立委托方数和履约率均未知。';
  const percent = rate === null ? '暂不可算' : new Intl.NumberFormat('zh-CN', {style:'percent', maximumFractionDigits:2}).format(rate);
  return `已核可评价任务 ${eligible} 项，独立委托方 ${independentClients} 个，按期履约率${percent}。`;
}
