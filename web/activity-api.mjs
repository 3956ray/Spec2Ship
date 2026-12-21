import {readFileSync} from 'node:fs';
import {assess} from '../src/passport/assessment.mjs';
import {scoreAssessment} from '../src/passport/execution-score.mjs';
import { collectActivity, MAX_BLOCKS } from '../scripts/collect-activity.mjs';
import { createReadOnlyHandler } from './subject-api.mjs';
import { checkDates } from '../scripts/activity-history.mjs';

function validateWindow(body) {
  if (typeof body.address === 'string' && Object.keys(body).every(k=>['address','fromDate','throughDate'].includes(k))) {
    checkDates(body);
    return;
  }
  const required = ['address','fromHeight','throughHeight'];
  if (Object.keys(body).length !== required.length || !required.every(key => Object.hasOwn(body,key)) ||
    typeof body.address !== 'string' || !Number.isSafeInteger(body.fromHeight) || !Number.isSafeInteger(body.throughHeight) ||
    body.fromHeight < 1 || body.throughHeight < body.fromHeight || body.throughHeight - body.fromHeight >= MAX_BLOCKS) {
    throw Error('input');
  }
}

export function scorePreview({report,evidence}){
  const review=assess(report,JSON.parse(evidence).matches);
  const {address,policy}=scoreAssessment(review);
  const {transactions,...summary}=address;
  return {policy,...summary,pending:transactions.pending.length,evidenceSha256:review.evidenceSha256};
}

export function createActivityHandler(settings = {}) {
  const sample=JSON.parse(readFileSync(new URL('./resources/release/activity-sample.js',import.meta.url),'utf8')
    .trim().replace(/^window\.activitySample\s*=\s*/,'').replace(/;$/,''));
  const sampleScore=scorePreview({report:JSON.parse(sample.reportText),evidence:sample.evidenceText});
  return createReadOnlyHandler({ maxConcurrent: 1, timeoutMs: 600_000, ...settings,
    remember:result=>({score:scorePreview(result),...settings.remember?.(result)}) }, {
    collect: collectActivity, validate: validateWindow, capabilities: { maxBlocks: MAX_BLOCKS, history:true, sampleScore },
    invalidInput: '请输入有效 ME 地址，日期须为有效的 UTC 日期，或指定连续的 1–30 个区块。',
    unavailable: '区块、交易索引、消息字节或回执未能对上。请核对高度与历史节点。',
  });
}
