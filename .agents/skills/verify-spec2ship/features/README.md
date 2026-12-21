# Spec2Ship 功能地圖

從 repo 根目錄執行。2.8 用 P28–P30 区分测试网自然交易、机构签收、节点切换及机房容灾。2.7 用 P25–P27 验收已购系列的持续监测和恢复。2.6 用 P22–P24 验收已购报告状态、换版、通知及续购。2.5 用 P18–P21 验证机构采购。评分按 [P17](behavior-score.md) 与 [P13](execution-score.md) 分开核对。历史回归分别重播 ME Hub 测试网案例与合成任务。

| 使用者意圖 | 可執行功能與預期結果 |
|---|---|
| P41 机构身份 | [机构、借贷合约、付款方与 Agent 授权](institution-mandate.md) |
| P42 首次评估 | [加密目标、费用托管与异步回调](assessment-oracle.md) |
| P43 私有报告 | [链上门槛、机构取件与独立验签](private-assessment.md) |
| P44 监测订阅 | [按次扣费、持续检查与恢复](assessment-subscription.md) |
| P38 真实记录评分登记 | [还款、摘要、本人授权和独立报告](score-feed.md) |
| P39 链上自动更新 | [监测、重算、确认与恢复](feed-monitor.md) |
| P40 借贷验证与机构签收 | [当前可用性、历史版本与签名回执](feed-check.md) |
| P37 链上评分与借贷示例 | [发布、查询、验证、更新与撤销](score-registry.md) |
| P36 云端机构采购和结算 | [ME 测试网 x402 与签收](hosted-me.md) |
| P34 HARBOR 云端监测 | [双协议进度与机构状态](harbor-monitor.md) |
| P35 ME 测试网 x402 | [隔离结算与实付证据](me-x402.md) |
| P32 英文官网和机构工作台 | [样本、采购、风控与财务界面](english-portal.md) |
| P33 指定范围采购 | [查询、报价、付款、签发、验签和签收](address-checkout.md) |
| P31 双语报告 | [英文提交包、交易详情和分级图例](english-reports.md) |
| P28 24 小时实测 | [实时观测与机构签收](soak.md) |
| P29 容灾 | [站点接管和节点切换](failover.md) |
| P30 机构补收 | [落后拒切、换库后原单验签](recovery.md) |
| P25 持续监测 | [地址与金库自动发现](address-watch.md) |
| P26 行为变化 | [自动重算与签名通知](auto-recompute.md) |
| P27 运行与容灾 | [故障恢复与接管](monitor-recovery.md) |
| P22 现在还能用吗 | [签名状态与时效](current-status.md) |
| P23 纠错、更新与撤销 | [版次、撤销及取件](report-changes.md) |
| P24 评分变更和费用 | [机构通知及按需续购](report-alerts.md) |
| P18 机构采购 | [订单与授权](orders.md) |
| P19 财务核销 | [转账、账单与退款](reconciliation.md) |
| P20 取件验签 | [跨进程恢复与签收](fulfillment.md) |
| P21 机器付款 | [x402 测试网购买](x402.md) |
| P17 分数从何而来，拦截是否正确 | [地址行为分与所选场景](behavior-score.md) · 逐笔复算权重、排除项、评级门槛、误放和误拒 |
| P1 查 B 的行為 | [按地址或 ME ID 查詢](passport-lookup.md) · 地址依執行角色篩選，身份依交易當時有效的綁定歸集 |
| P2 理解評級依據 | [核對委託執行](transfer-review.md) · 對照授權、實際到账與任務約定，區分按期完成、可歸責失敗與待核 |
| F7 查閱之前的機構報告 | [機構盡調樣板](institution-sample.md) · 保留原有借貸案例入口 |

当前接入与版本条件见[2.0 设计](../../../../docs/risk-passport/architecture.md)。舊版額度演示屬於機構信貸方向的歷史規劃。

[P3 · EVM 报告存证](evm-anchor.md) — 运行一笔本地委托付款，核对收款、报告版本和链上摘要。

[P4 · 机构付款执行方审查](institution-review-web.md) — 五个主网地址的查询、角色归因、逐笔依据和报告导出。

[P5 · 主体查询](subject-directory.md) — 600 块地址报告、测试网绑定、合成案例与其他主体的证据缺口。

[P6 · 本機開發工作流](development-workflow.md) — 同一輪的 Grok Bot 研究、Codex 變更和 Antigravity 獨立驗收可在不同程序間接續。

[P7 · 客户交付与验签](customer-release.md) — 用客户的浏览、采集、下载和复核路径验收机构试点。

[P8 · 地址历史与自动核验](address-history.md) — 默认历史索引、日期范围、四类行为及批量收付。

[P9 · 接收方独立核验](receiver.md) — 以外部信任锚核对客户两件套，分开签名、时效与最新状态。

[P10 · 自愿关联实验](voluntary-link.md) — 用本地链验证主动领取、更新、拒收旧版、撤销。无正式代币。

[P11 · 指定地址动态交付](dynamic-pair.md) — 试阅生成、双人试点、核对签署和状态。

[P12 · 地址评估与 Agent 归因](agent-assessment.md) — 独立授权与见证按操作归因。

[P13 · 地址执行分](execution-score.md) — 按主动交易去重，核对分数、等级和旧件。

[P14 · Agent 身份识别](agent-identity.md) — ERC-8004 登记与协议角色分开核对。

[P15 · 授权历史](authorization-history.md) — 对照登记、接受、撤销、过期和交易顺序。

[P16 · 协议行为与双文件交付](protocol-results.md) — Rillo 与 ME Guardian 的业务结果及双文件复核。
