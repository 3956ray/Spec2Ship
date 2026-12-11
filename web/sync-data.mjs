#!/usr/bin/env node
/**
 * Syncs real Meta Earth mainnet 5-address evidence into Spec2Ship/web/assets/data.js
 * Sources:
 *   - Risk-Passport-研究/ME主网五地址测试/五份Passport.json
 *   - Risk-Passport-研究/ME主网五地址测试/样本.json
 *
 * Output is a classic script attaching window.__SPEC2SHIP_DATA__ so index.html
 * opens cleanly both over file:// and http:// without CORS issues or build steps.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(__dirname, '../../Risk-Passport-研究/ME主网五地址测试');
const passportsPath = resolve(dataDir, '五份Passport.json');
const samplePath = resolve(dataDir, '样本.json');
const outPath = resolve(__dirname, 'assets/data.js');

const passports = JSON.parse(readFileSync(passportsPath, 'utf8'));
const sample = JSON.parse(readFileSync(samplePath, 'utf8'));

assert.equal(passports.length, 5, 'Expected exactly 5 mainnet passports');

// Build block metadata lookup
const blockByHeight = new Map();
let totalWindowTxs = 0;
for (const b of sample.blocks) {
  blockByHeight.set(b.height, {
    height: b.height,
    time: b.time,
    blockHash: b.blockHash,
    txCount: b.hashes.length,
  });
  totalWindowTxs += b.hashes.length;
}

// Reverse lookup profile key by address
const profileByAddress = {};
for (const [profile, addr] of Object.entries(sample.addresses)) {
  profileByAddress[addr] = profile;
}

// Group sample.rows by txHash + messageIndex for instant lookup
const rowsByTx = new Map();
for (const row of sample.rows) {
  if (!rowsByTx.has(row.hash)) {
    rowsByTx.set(row.hash, []);
  }
  rowsByTx.get(row.hash).push(row);
}

// Curated institutional review metadata grounded strictly in 五地址报告.md & 验证现有引擎.mts
const PROFILE_META = {
  pay: {
    profile: 'pay',
    shortLabel: '付款样本',
    roleTag: '主动付款 2 · 被动收款 1',
    oneLineVerdict: '在 3 笔银行转账中出现 3 次，但只有 2 次是付款方；另 1 次为被动收款，且与同一对手存在反向转账。',
    transferEngineCheck: {
      observedOutboundExecutions: 2,
      settledCount: 2,
      fulfillmentStatus: 'missing_accepted_instruction',
      grade: 'unrated',
      note: 'Spec2Ship 现有转账引擎把 2 笔主动转出识别为已到账（settled），但均因缺少客户事前接受指令，履约结论保持待评（unrated）。',
    },
    scopeSummary: '覆盖 ME Hub 主网（me-chain）连续 60 个区块（16,476,994 至 16,477,053，约 5 分钟）内 110 笔交易，按显式地址角色命中该地址 3 笔不同银行转账（2 笔发出、1 笔收到）。',
    evidenceGaps: [
      '缺少客户事前授权书（Grant/委托范围）与指定收款人、币种、金额及截止区块条款，无法证明这 2 笔转出属于“按约替客户履约”。',
      '交易对手 me15wx7g…04r0l 在区块 16,477,002 收到该地址 500,000 umec，又在区块 16,477,017 反向转回 1,991,552 umec，资金用途、是否为自转/回款或真实业务往来待证。',
      '样本仅覆盖 5 分钟（60 个区块）快照，缺乏完整接单台账，无法排查“已接单但逾期未上链”的隐性失败。',
      'Agent 身份未核实：公开链上转账成功不能证明背后由特定 Agent 软件或受托实体控制。',
    ],
    nextSteps: [
      {
        id: 'pay-1',
        title: '要求运营方提交 Agent 身份与密钥控制权声明',
        detail: '明确运营主体、执行地址、授权用途与有效期，并查验签名证明及与人机共用钱包的隔离边界。',
      },
      {
        id: 'pay-2',
        title: '核实对手 me15wx7g…04r0l 的反向资金往来背景',
        detail: '确认 500,000 umec 出款与 1,991,552 umec 回款的业务性质，排除同控循环刷量或资金归集混淆。',
      },
      {
        id: 'pay-3',
        title: '先以最小权限、限额白名单发起隔离试单',
        detail: '在正式授信打款前，绑定明确的任务编号、收款白名单、单笔上限与截止高度，验证完整闭环验收。',
      },
      {
        id: 'pay-4',
        title: '拉长历史窗口并接入完整接单清单后再评级',
        detail: '仅当掌握分母（全部已接任务）与可验证验收记录时，才从“待评”进入正式履约评估。',
      },
    ],
  },
  receive: {
    profile: 'receive',
    shortLabel: '收款样本',
    roleTag: '主动付款 0 · 被动收款 3',
    oneLineVerdict: '3 笔成功银行转账均将其列为收款方；可评价的主动付款样本为 0，不能把收款记录当成代付能力证明。',
    transferEngineCheck: {
      observedOutboundExecutions: 0,
      settledCount: 0,
      fulfillmentStatus: 'no_outbound_execution_observed',
      grade: 'unrated',
      note: 'Spec2Ship 转账引擎在此地址上返回 0 条主动执行观察（收款属于被动行为，不计入执行履历）；零次可评是资料状态，绝非零分或失败。',
    },
    scopeSummary: '覆盖 ME Hub 主网（me-chain）区块 16,476,994 至 16,477,053 内 110 笔交易，命中 3 笔不同银行转账，该地址在 3 笔中均仅承担被动收款方（to_address）角色。',
    evidenceGaps: [
      '主动付款样本数为 0：三笔收款均由其他地址发起，完全无法证明该地址具备发起付款、遵守授权上限或按期履约的操作能力。',
      '缺乏该地址作为付款执行者的历史记录，也无任何客户委托协议或验收凭据。',
      '仅凭 5 分钟内收到 3 笔总计35,068,526 umec 的入账，无法判断其为归集地址、业务收款户还是外部中转地址。',
      'Agent 身份、信用等级与安全性均未核实/未评估。',
    ],
    nextSteps: [
      {
        id: 'rcv-1',
        title: '切勿因“有 3 笔成功转账记录”误判其具备代付经验',
        detail: '向业务方明确：被动收款记录 ≠ 付款执行能力，当前可评价主动样本为 0。',
      },
      {
        id: 'rcv-2',
        title: '核对候选方是否提供了错误的收款地址而非执行地址',
        detail: '确认 Agent B 实际用于签名广播付款交易的执行地址；若另有执行地址，须单独查验该执行地址的 Passport。',
      },
      {
        id: 'rcv-3',
        title: '若确需用该地址执行付款，必须从零开始隔离试单',
        detail: '配置独立小额额度、限定收款人白名单与人工复核，先产出首份可验证的主动执行与验收凭据。',
      },
    ],
  },
  issue: {
    profile: 'issue',
    shortLabel: '身份模块样本',
    roleTag: '发行方 4 笔 · 96 条消息',
    oneLineVerdict: '在 4 笔成功交易中以 issuer 字段出现，批量处理 69 条 KYC 审批、25 条 SBT 创建与 2 条更新；但无银行转账执行样本。',
    transferEngineCheck: {
      observedOutboundExecutions: 0,
      settledCount: 0,
      fulfillmentStatus: 'outside_transfer_adapter',
      grade: 'unrated',
      note: '现有银行转账引擎在此地址上返回 0 条付款执行观察；96 条 KYC/SBT 发行记录来自主网模块消息解析，不能替代资金付款履历。',
    },
    scopeSummary: '覆盖 ME Hub 主网（me-chain）区块 16,476,994 至 16,477,053 内 110 笔交易，命中 4 笔身份模块交易共 96 条确认消息（69 条 MsgApprove、25 条 MsgCreateSBT、2 条 MsgUpdate）。',
    evidenceGaps: [
      '仅凭消息内的 issuer 字段，不能将其认定为每笔交易的唯一签名者，亦无法确认多签/代发架构。',
      '链上批处理消息全部确认，但无法判断链下 KYC 审核合规质量、误批率或是否存在撤销/申诉。',
      '该窗口内无任何资金转账（MsgSend）或委托付款履历，不能直接推导其资金托管或机构付款能力。',
      'Agent 身份未核实：高频批量上链可能是自动化运维脚本，但不能自动等同于经授权的受托 Agent。',
    ],
    nextSteps: [
      {
        id: 'iss-1',
        title: '区分“身份发行权限”与“机构付款执行权限”',
        detail: '身份模块批处理记录仅反映模块发行角色，不可跨场景直接授予资金转移权限。',
      },
      {
        id: 'iss-2',
        title: '核验实际签名密钥与交易费用支付方',
        detail: '如业务合作涉及身份签发，需单独查验交易签名者集合、治理权限与链下审核 SLA。',
      },
      {
        id: 'iss-3',
        title: '如拟委托资金操作，须使用独立执行钱包并另行验资试单',
        detail: '避免将身份发行地址与机构资金付款地址混用，降低权限交叉风险。',
      },
    ],
  },
  stake: {
    profile: 'stake',
    shortLabel: '质押样本',
    roleTag: '提奖 1 笔 · 定存 1 笔',
    oneLineVerdict: '完成 1 笔提取委托奖励与 1 笔定期存入，链上均成功；但无对外付款、借款条款或代客验收记录。',
    transferEngineCheck: {
      observedOutboundExecutions: 0,
      settledCount: 0,
      fulfillmentStatus: 'outside_transfer_adapter',
      grade: 'unrated',
      note: '现有银行转账引擎在此地址上返回 0 条付款执行观察；2 笔质押模块操作属于质押模块操作，无法证明代客付款能力。',
    },
    scopeSummary: '覆盖 ME Hub 主网（me-chain）区块 16,476,994 至 16,477,053 内 110 笔交易，命中 2 笔质押模块交易（1 笔 MsgWithdrawDelegatorReward、1 笔 MsgDoFixedDeposit）。',
    evidenceGaps: [
      '没有观察到任何对外银行转账（MsgSend）或受托支付执行记录。',
      '无关联借款协议、还款记录或客户验收凭据，借款信用与代客资金管理能力均为“待评”。',
      '质押操作角色（delegator_address / account）无法区分操作资金是自有资金还是受托管理资金。',
      '样本窗口仅 5 分钟，且 Agent 身份与安全评估均为未核实/未评估。',
    ],
    nextSteps: [
      {
        id: 'stk-1',
        title: '不把质押/理财交互当作机构付款履约依据',
        detail: '提奖与定期存入无法验证该地址在多收款方、限额与截止时间约束下的付款纪律。',
      },
      {
        id: 'stk-2',
        title: '若涉及资金管理或借贷评审，补齐链下合同与历史快照',
        detail: '要求提供完整钱包清单、资金归属证明与更长周期的仓位变化记录。',
      },
      {
        id: 'stk-3',
        title: '如需委托对外转账，按新执行方流程安排最小权限试单',
        detail: '明确任务范围、收款人白名单与人工复核机制。',
      },
    ],
  },
  rollup: {
    profile: 'rollup',
    shortLabel: 'Rollapp 样本',
    roleTag: '状态提交 2 笔 · 均为 PENDING',
    oneLineVerdict: '在 Hub 作为 creator 提交 2 笔 Rollapp 状态更新均上链成功，但提交时状态均为 PENDING，终局结果待核。',
    transferEngineCheck: {
      observedOutboundExecutions: 0,
      settledCount: 0,
      fulfillmentStatus: 'outside_transfer_adapter',
      grade: 'unrated',
      note: '现有银行转账引擎在此地址上返回 0 条付款执行观察；2 笔 Hub 状态提交成功仅说明消息落链，不代表 Rollapp 状态已终局确认。',
    },
    scopeSummary: '覆盖 ME Hub 主网（me-chain）区块 16,476,994 至 16,477,053 内 110 笔交易，命中 2 笔 Rollapp 状态更新交易（rollapp_id: mecheckin_101-1，分别覆盖 99 块与 94 块）。',
    evidenceGaps: [
      '两笔交易的 state_update 事件状态均为 PENDING：只能记 2 次 Hub 提交成功，后续是否进入最终确认（FINALIZED）或遭遇挑战尚未在本窗口内核实。',
      '对 Rollapp 内部用户交易的最终结果、Sequencer/运行者法律实体身份及服务安全性，需要独立链下与 Rollapp 侧证据。',
      '该地址在本窗口内无任何对外付款执行记录，不能作为机构代付能力依据。',
      'Agent 身份未核实：周期性状态提交属于基础设施运维模式，不能自动认定为已认证的业务 Agent。',
    ],
    nextSteps: [
      {
        id: 'rlp-1',
        title: '追踪两笔 PENDING 状态更新的终局结果',
        detail: '在更晚区块高度核对 mecheckin_101-1 批次（起始 27,820,254 与 27,820,353）是否最终确认。',
      },
      {
        id: 'rlp-2',
        title: '勿将基础设施状态提交者与机构付款执行钱包混淆',
        detail: '如确需与该 Rollapp 运营方开展资金往来，须获取独立收付款钱包与主体授权文件。',
      },
      {
        id: 'rlp-3',
        title: '补充独立安全与运维架构核验',
        detail: '在涉及 Rollapp 跨链资产依赖前，完成桥接机制、故障恢复与运营主体尽调。',
      },
    ],
  },
};

// Enrich each passport with grouped transaction details from 样本.json
const enrichedPassports = passports.map((rawPassport) => {
  const addr = rawPassport.address;
  const profile = profileByAddress[addr];
  assert.ok(profile, `Unknown profile for address ${addr}`);
  const meta = PROFILE_META[profile];

  // Collect all distinct transactions for this address from sample.rows
  const txMap = new Map();
  const roleCounters = {
    activeTx: 0,
    passiveTx: 0,
    activeMessages: 0,
    passiveMessages: 0,
    paymentSentTx: 0,
    paymentReceivedTx: 0,
    otherActiveTx: 0,
    confirmedMessages: 0,
    failedMessages: 0,
    unknownMessages: 0,
    byRoleField: {},
    byAction: {},
  };

  for (const act of rawPassport.activities) {
    roleCounters.byAction[act.action] = {
      distinctTx: act.distinctTx,
      confirmed: act.messageResults.confirmed,
      failed: act.messageResults.failed,
      unknown: act.messageResults.unknown,
      passive: act.passive,
    };
    const totalMsg = act.messageResults.confirmed + act.messageResults.failed + act.messageResults.unknown;
    roleCounters.confirmedMessages += act.messageResults.confirmed;
    roleCounters.failedMessages += act.messageResults.failed;
    roleCounters.unknownMessages += act.messageResults.unknown;
    if (act.passive) {
      roleCounters.passiveMessages += totalMsg;
    } else {
      roleCounters.activeMessages += totalMsg;
    }
    if (act.action === 'payment_sent') roleCounters.paymentSentTx += act.distinctTx;
    else if (act.action === 'payment_received') roleCounters.paymentReceivedTx += act.distinctTx;
    else roleCounters.otherActiveTx += act.distinctTx;

    for (const ev of act.evidence) {
      const txRows = rowsByTx.get(ev.txHash) || [];
      const matchedRow = txRows.find((r) => r.index === ev.messageIndex);
      assert.ok(matchedRow, `Missing row for ${ev.txHash}#${ev.messageIndex}`);

      // Determine exact role field(s) this address occupied in this message
      const matchedFields = Object.entries(matchedRow.roles)
        .filter(([, val]) => val === addr)
        .map(([k]) => k);
      for (const f of matchedFields) {
        roleCounters.byRoleField[f] = (roleCounters.byRoleField[f] || 0) + 1;
      }

      if (!txMap.has(ev.txHash)) {
        const blk = blockByHeight.get(matchedRow.height);
        txMap.set(ev.txHash, {
          txHash: ev.txHash,
          explorerUrl: `https://explorer.mec.me/en-US/transactions/${ev.txHash}?netType=hub`,
          height: matchedRow.height,
          time: blk ? blk.time : null,
          blockHash: blk ? blk.blockHash : null,
          action: act.action,
          passive: act.passive,
          msgType: matchedRow.type,
          roleFields: matchedFields,
          roles: matchedRow.roles,
          code: matchedRow.code,
          paid: matchedRow.paid ?? null,
          amount: matchedRow.amount ?? null,
          transfers: matchedRow.transfers ?? null,
          stateEvents: matchedRow.state_events ?? null,
          events: matchedRow.events ?? [],
          messageCount: 0,
          results: { confirmed: 0, failed: 0, unknown: 0 },
          messages: [],
        });
      }
      const txEntry = txMap.get(ev.txHash);
      txEntry.messageCount += 1;
      txEntry.results[ev.result] += 1;
      txEntry.messages.push({
        messageIndex: ev.messageIndex,
        result: ev.result,
        events: matchedRow.events ?? [],
        rollappStatesAtSubmission: ev.rollappStatesAtSubmission ?? null,
      });
    }
  }

  const transactions = Array.from(txMap.values()).sort((a, b) => a.height - b.height);
  roleCounters.activeTx = transactions.filter((t) => !t.passive).length;
  roleCounters.passiveTx = transactions.filter((t) => t.passive).length;

  return {
    profile,
    meta,
    roleCounters,
    transactions,
    canonicalPassport: rawPassport,
  };
});

// Order samples so "pay" (付款样本) is first — directly answering「这笔钱是它付的，还是它收到的？」
const ORDER = ['pay', 'receive', 'issue', 'stake', 'rollup'];
enrichedPassports.sort((a, b) => ORDER.indexOf(a.profile) - ORDER.indexOf(b.profile));

const payload = {
  generatedAt: '2026-12-10T14:20:00+08:00',
  provenance: {
    visualSource: '按 Juice-1 Editorial Brief 本地高保真实现（当前环境未登录 Juice-1 MCP，接通后可无损替换母版）',
    dataSources: [
      'Risk-Passport-研究/ME主网五地址测试/五份Passport.json',
      'Risk-Passport-研究/ME主网五地址测试/样本.json',
      'Risk-Passport-研究/ME主网五地址测试/五地址报告.md',
    ],
    officialNodeConfigUrl:
      'https://github.com/openmetaearth/meta-earth-js-sdk/blob/a56f3e936396de8689c2fc8667ad7306765eee9f/src/config/define.ts',
    capturedEndpoint: sample.source,
  },
  window: {
    chain: sample.chain,
    fromHeight: sample.first,
    throughHeight: sample.last,
    blockCount: sample.blocks.length,
    totalWindowTxs,
    distinctMatchedTxs: new Set(sample.rows.map((r) => r.hash)).size,
    totalMatchedMessages: sample.rows.length,
    startTimeUtc: sample.blocks[0].time,
    endTimeUtc: sample.blocks[sample.blocks.length - 1].time,
    startTimeBjt: '2026-12-10 10:56:19 UTC+8',
    endTimeBjt: '2026-12-10 11:01:26 UTC+8',
  },
  meIdPolicy: {
    headline: 'ME ID 仅在有效绑定区间 [fromHeight, untilHeight) 内聚合',
    strictNotice:
      '本页展示的 5 个 ME 主网地址按 5 种独立业务角色抽样采集，彼此之间没有任何已核实的 ME ID 绑定关系。只在有证据的绑定时段内核算该身份的行为。',
    rules: [
      '区间规则：身份归属采用含起点、不含终点的半开区间 [fromHeight, untilHeight)，历史绑定早于该区间的交易仅留存在单地址历史中单列展示。',
      '去重规则：同一任务跨地址出现时，按签发方与任务编号仅计入一次，防止多钱包重复刷单。',
      '当前样本状态：本次没有采集这五个地址的 ME ID 绑定证据，按五个独立地址出具报告。',
    ],
  },
  passports: enrichedPassports,
};

mkdirSync(resolve(__dirname, 'assets'), { recursive: true });
const jsOutput = `/* Auto-generated by Spec2Ship/web/sync-data.mjs from real ME mainnet 5-address evidence. */\nwindow.__SPEC2SHIP_DATA__ = ${JSON.stringify(payload, null, 2)};\n`;
writeFileSync(outPath, jsOutput, 'utf8');

console.log(
  `Synced ${enrichedPassports.length} passports, ${payload.window.distinctMatchedTxs} distinct txs, ${payload.window.totalMatchedMessages} messages -> ${outPath}`
);
