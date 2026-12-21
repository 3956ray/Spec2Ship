# 技能（Skills）

产品迭代沿用 pstack 的证据、复核和维护流程。当前 [功能验收](verify-spec2ship/features/README.md) 覆盖 P1 至 P44。上游版本见 [PSTACK-VERSION](PSTACK-VERSION)。

[P41](verify-spec2ship/features/institution-mandate.md) 至 [P44](verify-spec2ship/features/assessment-subscription.md) 把机构身份、托管、回调和订阅加入 pstack 联合验收。CI 使用隔离数据库和本地 EVM。测试网只读验收见[借贷集成](../../docs/risk-passport/assessments.md)。

[P38](verify-spec2ship/features/score-feed.md) 至 [P40](verify-spec2ship/features/feed-check.md) 将 [自动重算](verify-spec2ship/features/feed-monitor.md)、本地链、恢复与签收接入 pstack 的 `--chain --commerce` 联合路径。公网凭证独立验证。

[P37](verify-spec2ship/features/score-registry.md) 通过 pstack 的本地 `--chain` 路径检查评分登记和借贷判断。独立验收另用 `npm run registry:verify` 只读检查 ME 测试网八笔交易。

[P36](verify-spec2ship/features/hosted-me.md) 将数据库切换、签名前中断和历史取件纳入采购回归。公网支付另查签名和链上凭证。

[P34](verify-spec2ship/features/harbor-monitor.md) 与 [P35](verify-spec2ship/features/me-x402.md) 分别记录云端进度与支付证据。pstack 本地验收脚本在启用临时链时加入 P35 结算测试，公开链广播始终独立执行。上游插件版本保持不变。

[P32](verify-spec2ship/features/english-portal.md) 与 [P33](verify-spec2ship/features/address-checkout.md) 新增英文交互、独立签发证书和付款恢复回归。2026-12-20 逐项目比对 cursor/plugins 6e5454d 的六个技能目录和许可证，内容未变。更新上游版本记录和本地回归入口。

2.9 [P31 双语报告](verify-spec2ship/features/english-reports.md) 将签发、取件、离线验证、旧版本复算和桌面、手机、A4 排版纳入交付检查。上游 pstack 保持原锁定版本。

2.8 新增 P28–P30。P30.log 核对接管条件与机构原单，真实演练独立保存。2026-12-20 核对 pstack 上游与六个技能及许可证，仍为 37a77f7。产品验收保存 P28-P29.log（离线）。按 [P28](verify-spec2ship/features/soak.md) 和 [P29](verify-spec2ship/features/failover.md) 另存原始时间序列、故障前后证据与独立复核结论。无新事件不能把通知判为通过。见 LE-022。

2.7 增加 P25–P27 监测、重算与容灾测试。2026-12-19 核对 cursor/plugins main 和本机六项 pstack 技能及许可证，版本与内容一致。工作流新增 P25-P27.log，测试网与离线证据分开。见 LE-020、LE-021。

2.6 依次验收 [签名状态](verify-spec2ship/features/current-status.md)、[更正与撤销](verify-spec2ship/features/report-changes.md)、[提醒与费用](verify-spec2ship/features/report-alerts.md)。2026-12-19 再次与 cursor/plugins 上游核对，六项技能和许可证内容一致，保留原版。项目验收新增 P22-P24.log、独立回归与临时机构浏览器演练。维护记录见 LE-019。

這個資料夾放**所有工具共用**的技能。Codex（ChatGPT Desktop）和 Antigravity 都會自動掃描 repo 的 `.agents/skills/`（見 `knowledge/sources/registry.md` 的 S-0004、S-0005）；Grok Bot 透過 repo clone 讀取。一個技能一個資料夾，裡面必須有帶 frontmatter（`name`、`description`）的 `SKILL.md`。

> 為什麼不是根目錄的 `skills/`：兩個開發工具的官方預設位置都是 `.agents/skills/`，放這裡不用額外設定。

## 目前的技能

2.5 依次核对 [订单](verify-spec2ship/features/orders.md)、[对账](verify-spec2ship/features/reconciliation.md)、[交付](verify-spec2ship/features/fulfillment.md) 和 [x402](verify-spec2ship/features/x402.md)。2026-12-19 核对 cursor/plugins 上游指针，六份技能及许可证与上游一致。项目用 `npm run verify:product -- --commerce` 记录数据库回归，测试网实付另验。

2.4 先验 [P17 四维评分与场景核对](verify-spec2ship/features/behavior-score.md)。2.3 入口为 [P14 身份](verify-spec2ship/features/agent-identity.md)、[P15 授权](verify-spec2ship/features/authorization-history.md)与 [P16 协议结果](verify-spec2ship/features/protocol-results.md)。2.2 入口为 [P13](verify-spec2ship/features/execution-score.md) 与 [P12](verify-spec2ship/features/agent-assessment.md)。2026-12-18 核对 cursor/plugins 的六个已用技能及许可证，内容与新版一致。版本指针已更新。功能页、验收脚本与项目测试同步维护，保留上游技能原文。

| 技能 | 用途 | 來源 | 擁有者 |
|---|---|---|---|
| [verify-spec2ship](verify-spec2ship/SKILL.md) | 驅動 Spec2Ship Demo、留證據、驗收 PR（含 feature map） | pstack 格式，含可執行的雙入口 CLI 驗證 | mang sheng |
| [research-claim-check](research-claim-check/SKILL.md) | 查證一條論斷並寫進知識庫 | 自建，由錯題本 LE-001 晉升 | 同事 A / 同事 B |
| pstack 子集（執行 `scripts/vendor-pstack.sh` 後出現） | create/maintain-verification-skill、correct、reflect 等 | [cursor/plugins](https://github.com/cursor/plugins/tree/main/pstack)，MIT | — |

## 新技能從哪來
**只從錯題本晉升**（`knowledge/lessons/LESSONS.md`）：同類問題在不同日期或任務出現 2–3 次，而且無法用架構、lint 或測試解決（需要判斷力或多步驟）時，才做成技能。不憑感覺預先建空技能。

## 晉升步驟
1. 開分支 `skill/<name>`。
2. 寫 `SKILL.md`：frontmatter 的 `description` 要寫清楚**什麼情況下用**（工具靠它決定要不要載入）。正文寫步驟、驗收標準、一個失敗範例。
3. 第一次使用當測試：在 PR 裡附一次實際執行的紀錄。
4. 錯題本條目改 `status: promoted`、填 `promoted_to`，`knowledge/log.md` 追加 `promote | …`。
5. 任一位同事審核後合併；涉及資金、安全、合約、對外發言的技能一律 mang sheng 批准。

## 上限與瘦身
- 技能總數（不含 pstack 子集）超過 20 個，先合併或淘汰再加。
- 每兩週由乾淨上下文的 Agent 檢查：有沒有重疊、過時、或已經被 lint 取代的技能。
