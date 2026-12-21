# 本机核对一笔受托付款

适用范围是已支持的 ME Hub Candy 退款合约及其已核实版本。使用方先确定委托审核人和历史档案见证人各自的受信签名地址，以及两者有权证明哪个主体和哪份台账。全部材料在本机读取。

## 先看真实归档

```sh
node scripts/review-payment.mjs --id local-refund-review > review.json
```

默认输入是发布包已固定 SHA-256 的主网退款。输出列出调用者、付款合约、实际收款人、区块和实付金额 100,000,000 umec。报告主体为操作员。只有到账依据时，授权和指令比对均为 unknown，履约为 pending。报告可以交给 `scripts/issuance.ts` 签发，签发时使用同一个 `--id`。

## 接入自己的材料

```sh
node scripts/review-payment.mjs --id case-001 --evidence refund.json \
  --evidence-sha256 "$TRUSTED_EVIDENCE_SHA256" --materials local-task.json \
  --issuer "$INSTITUTION_SIGNER" --witness "$INDEPENDENT_RECORDS_SIGNER" > review.json
```

`--evidence` 是与归档相同结构的链上交易、事件和高度固定的合约版本回执。自有文件的预期摘要须来自经独立验证的节点归档或受信采集渠道。给任意文件计算本机摘要只可检查字节一致性。通用代币转账、其他合约、分批付款和多次尝试需要各自的适配及任务对账。

`local-task.json` 有三个可选键 `instruction`、`grant`、`history`。每项形如 `{"message":{…},"signature":"0x…"}`。指令、授权各由机构签署，历史材料由不同且独立受信的档案见证人签署。在 `scripts/review-payment.mjs` 中导入 `domain` 和 `types`；签署调用形式为 `signer.signTypedData(domain, types.Instruction, message)`，其余分别用 `types.Grant`、`types.History`。完整可运行的材料组装示例在 [payment-review.test.ts](../tests/payment-review.test.ts)。

| 材料 | 签入哪些字段 |
|---|---|
| 三份共用 | `context` 取 institution 或 synthetic，另含 `taskId, principal, network, payer, operator`。这里的 payer 是链上实际出款账户，operator 是实际调用者；经济委托主体另外列在 principal。 |
| Instruction | `recipient, asset, amount, deadlineHeight`。任务约定是向该收款人在截止区块内一次支付精确金额，以到账为验收。 |
| Grant | `recipient, asset, limit, fromHeight, untilHeight`。授权区间两端都包含在内。金额和额度均为最小单位的非负十进制字符串，区块高度用 JSON 安全整数。 |
| History | `actionId` 对应网络、交易哈希和消息序号，`instructionHash, grantHash` 为各自 EIP-712 摘要。 `partiesRecord` 指向证明委托主体、付款账户与操作员关系的审计记录。 `acceptedAtHeight, acceptanceRecord` 证明 B 已接受该版原指令。 `grantRecordedHeight, grantStateRecord, grantActiveAtExecution, remainingAtExecution` 证明当时授权、撤销检查及真实剩余额度。 `uniqueTaskMatch, disputed` 声明是否已唯一归到该任务及有无争议。未知记录引用填空字符串、未知高度填 0，未提供文件的摘要可填 32 字节全零。 |

历史见证允许事后整理，但必须能出示执行前已经留存的原始记录，且能把接受及授权对应到本次执行。相同控制人的两个地址也无法建立独立性，须由机构在受信配置时核实。程序能验证签名、摘要、时间次序和相互关联；档案的真实性及完备性由选定的见证来源和审核人负责。同块先后暂缓判断。当前版本使用见证人留存的 B 接单记录，未直接验证 B 自己的接单签名。

同一笔付款可以出现在地址报告、ME ID 汇总和后续订正版中。汇总时按 `actionId`（链、交易哈希、消息序号）去重。`expected` 只保存签过名的任务要求，`provenance.evidenceSha256` 指向实际结算文件。二者的归属依赖见证人同时签认 `actionId`、任务编号、双方角色和委托摘要。`paymentToTaskMatch=unique_in_witness_records` 只表示在该见证人的业务台账里唯一。单次运行不会跨文件搜索其他认领；若不同任务主张同一付款，汇总方须保留两方证据并转争议复核，暂停累计履约。

## 如何阅读

先看 settlement，再看 instructionChecks 中的四项对照与 authorization。指令金额匹配、在授权内、B 已接受并有可追溯历史时，disposition 才能成为 matched_within_grant。多付可以同时显示“指令有偏差”和“额度内”。历史授权缺失时，即使实付吻合，结论也留待补证。冲突进入 disputed。缺失的证明在 missing 逐项列出，签名无效或链上材料与可信摘要不符时，命令退出码为 1。还款能力、信用额度及通用 Agent 评级留待有相应数据时另行评估。
