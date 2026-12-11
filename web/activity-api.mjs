import { collectActivity, MAX_BLOCKS } from '../scripts/collect-activity.mjs';
import { createReadOnlyHandler } from './subject-api.mjs';

function validateWindow(body) {
  const required = ['address','fromHeight','throughHeight'];
  if (Object.keys(body).length !== required.length || !required.every(key => Object.hasOwn(body,key)) ||
    typeof body.address !== 'string' || !Number.isSafeInteger(body.fromHeight) || !Number.isSafeInteger(body.throughHeight) ||
    body.fromHeight < 1 || body.throughHeight < body.fromHeight || body.throughHeight - body.fromHeight >= MAX_BLOCKS) {
    throw Error('input');
  }
}

export function createActivityHandler(settings = {}) {
  return createReadOnlyHandler({ maxConcurrent: 1, timeoutMs: 120_000, ...settings }, {
    collect: collectActivity, validate: validateWindow, capabilities: { maxBlocks: MAX_BLOCKS },
    invalidInput: '请输入有效 ME 地址及连续的 1–30 个历史区块。',
    unavailable: '区块、交易索引、消息字节或回执未能对上。请核对高度与历史节点。',
  });
}
