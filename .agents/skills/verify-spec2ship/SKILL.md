---
name: verify-spec2ship
description: Verify Spec2Ship Risk Passport P1–P44, including institutional mandates, private assessment callbacks, subscription recovery, the ME testnet score registry, sample lending decisions, hosted ME checkout, scheduled cloud observation, isolated Meta Earth testnet x402 and the English portal, scoped checkout, signed issuance, evidence, portable reports, Agent authority, behavior scores, orders, reconciliation, delivery, x402 testnet purchases, signed report status, corrections, revocation, notifications optional renewal, testnet monitoring, recomputation and recovery. Use before handoff and for independent acceptance.
---

# 驗證 Spec2Ship

從 [功能地圖](features/README.md) 選取受影響路徑。作者先自測；獨立驗收者在待審分支重跑並記錄結論。

[2.0 操作手册](../../../docs/risk-passport/verification.md) · 安装依赖后执行 `npm run verify:product`。有 Anvil 时加 ` -- --chain`。保存 summary.json 和失败日志，未测的网络、部署与客户采用不得判通过。

## Launch

在 repo 根目錄使用 Node 24 及 Python 3.9+。CLI 每次查詢即啟動並退出，可平行執行。查詢不需要安裝套件；型別檢查需先執行 `npm ci`。

```sh
node src/cli.ts --help
```

## Doctor

```sh
node src/cli.ts --dataset testnet --address me1hjgw84q08gy9h09kuwl6nds5h92ggvj70w5rq7
```

預期退出碼 0、network 為 mechain_400-1、throughHeight 為 5488828；觀察到一筆 settled，缺少已接受的任務指令。這條指令驗證本機可讀的存檔資料。若結果意外，重跑此檢查，檢查 Node 版本及所處分支。

## Drive

[P41](features/institution-mandate.md) [P42](features/assessment-oracle.md) [P43](features/private-assessment.md) [P44](features/assessment-subscription.md) 用 `npm run verify:assessment` 或联合路径的 P41-P44-local.log。读链另跑 `npm run assessment:verify` 和 `node scripts/assessment/browser.mjs`。独立审查只读，不运行部署和交易脚本。区分付款、回调、订阅、再次扫描和真实行为变化。不得提交机构明文报告、密钥、盐或会话。

[P38](features/score-feed.md) [P39](features/feed-monitor.md) [P40](features/feed-check.md) 联合验收。执行 `npm run verify:feed` 或全量 `npm run verify:product -- --chain --commerce`，检查 P38-P40-local.log。公网另跑 `npm run feed:verify` 与 `node scripts/feed/browser.mjs`，区分历史回放、当前状态和真实新交易。不得用第三方地址代签。

按 [P37](features/score-registry.md) 分开验收本地合约、公开回执与页面。使用 `npm run verify:registry` 及 `npm run registry:verify`。合成评分与原单分别留证。验收不部署、不重发交易。

按 [P32](features/english-portal.md) 和 [P33](features/address-checkout.md) 运行 `npm run verify:portal` 与 `npm run verify:checkout`。检查买方、接收人、财务页面与真实下载文件。保存原始签名报价，核对查询范围、对账路径、签发证书和原单恢复。区分只读实采、模拟结算、月结应收和公开测试网支付。

2.9 [P31](features/english-reports.md) 用 `npm run verify:protocol` 复查五档边界与双语导出。另打开英语入口、两份 HTML 和配套 A4 PDF 检查交互、文字和签名。

2.8 [P30](features/recovery.md) 用 `npm run verify:recovery` 验收备库落后拒切、机构补收与重放保护。

2.8 按 [P28](features/soak.md) 和 [P29](features/failover.md) 单独核对时间窗口、交易、签收、独立故障域。运行 `npm run verify:soak` 后，按[观测手册](../../../docs/risk-passport/observation.md) 对真实时间及接管证据另行验收。

2.7 按 [P25](features/address-watch.md)、[P26](features/auto-recompute.md)、[P27](features/monitor-recovery.md) 验收。运行 `npm run verify:monitor`，公网实测另行标注来源和起止高度。

2.6 按 [P22](features/current-status.md) → [P23](features/report-changes.md) → [P24](features/report-alerts.md) 验收。先读[已购报告操作手册](../../../docs/risk-passport/lifecycle.md)，运行 `npm run verify:lifecycle` 与 `npm run verify:commerce`。检查 `--commerce` 产生的 P22-P24.log 无跳过。用 `npm run verify:lifecycle:ui` 另验浏览器，保留输出的截图和模拟证据。真实历史订单只读查状态，不用它演练撤销、变更和扣款。独立验收检查同观察范围、在途订单防重、恢复时拒绝版次回退和通知断线重读。

2.5 按 [P18](features/orders.md) → [P19](features/reconciliation.md) → [P20](features/fulfillment.md) → [P21](features/x402.md) 验收。依 [采购手册](../../../docs/risk-passport/commerce.md) 启动本地 PostgreSQL 或指定独立测试库。运行 `npm run verify:commerce`，总验收用 `npm run verify:product -- --chain --commerce`。检查 P18-P21.log 有实际数据库用例且无跳过。数据库测试只使用临时 schema 和本机 HTTP。禁止在 CI 或验收重跑时触发付款。公网上链独立记录原单号、网络、实际到账、交易位置、版本摘要和本地签收，复核用 `recheck`。留证排除会话、付款签名、密钥和登录链接。

2.4 使用 `npm run verify:protocol` 回放四组真实测试网快照与一组独立的以太坊登记读取。按 [P14](features/agent-identity.md)、[P15](features/authorization-history.md)、[P16](features/protocol-results.md) 和 [P17](features/behavior-score.md) 分项验收。必须重算分母、核对保护性拦截、分开核验授权与签名时点，验证无证据不归因。记录授权范围、业务与上链结果、拒绝项及证据缺口。用户明确要求实时重跑时用[操作手册](../../../docs/risk-passport/protocol.md)的在线采集命令，禁止把缓存回放表述为新采集。

2.2 按 [P13](features/execution-score.md) 重算分数与等级，核实未知、小样本与部分覆盖，另按 [P12 功能页](features/agent-assessment.md) 核对地址和 Agent 两种范围、分母、缺口、外部信任来源、双文件一致性。使用 `npm run workbench -- 4832` 独立验证合成演练。

```sh
python3 .agents/skills/verify-spec2ship/scripts/drive.py
npm run typecheck
npm test
python3 scripts/kb_lint.py
```

drive 逐一呼叫正常 CLI，驗證真實摘錄、合成案例的兩個入口、身份邊界、空結果、未知主體、互斥參數和重播。逐筆判定的失敗、待核與衝突用例另見 tests。F7 沿用[機構報告頁的預覽驗收](features/institution-sample.md)。

## Evidence

驗收 Grok Bot、Codex 與 Antigravity 的交接時，依 [P6 工作流驗收頁](features/development-workflow.md) 從 CLI 啟動一輪，核對各階段的實際收件、回覆來源與結束狀態。

drive 會印出本次唯一證據目錄，內含完整命令、標準輸出、錯誤與退出碼。驗收摘要應列功能 ID、資料來源、期望、實際值及未驗證範圍。測試網摘錄可點 JSON 中的 source 回查；合成案例只用來驗證政策。F7 另記兩欄的數值及展開明細的結果。

## Cleanup

CLI 退出即釋放資源。drive 保留 .agents/skills/verify-spec2ship/evidence/ 內的記錄供重看；該目錄受 gitignore 排除。正式驗收在待審分支使用獨立環境重跑。

## EVM 存证

使用 Node 24、项目锁定的 solc-js 及 PATH 中的 Anvil。从仓库根目录运行 `npm ci`、`npm run evm:build`、`npm run evm:demo`。检查结果目录的地址报告两版、模拟 ME ID 报告、回执和 verification.json。分别核对到账余额差、角色、任务计数、摘要及版本事件。脚本只在新启动的本机节点执行写入，退出时关闭自己的节点，保留证据。运行 `npm run evm:probe -- <结果目录>/passport-v2.json` 可向公开测试网发起只读兼容性核验。
