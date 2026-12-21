# 知識庫時間線

只追加，不修改。格式：`## [YYYY-MM-DD] <ingest|query|lint|decision|promote> | <標題>`。
看最近 10 條：`grep "^## \[" knowledge/log.md | tail -10`

## [2026-11-30] ingest | 建立知識庫骨架
Grok Bot 建立 SCHEMA、index、log、glossary、decisions、research、sources、lessons。

## [2026-11-30] decision | ADR-0001〜0004 起草
定位、差異說法、知識庫選型、工具分工，狀態 proposed，待 mang sheng 批准。

## [2026-11-30] ingest | 協作模式調研
X、GitHub 與官方文件，結論見 research/collaboration-patterns.md，來源 S-0001〜S-0018。

## [2026-11-30] promote | LE-001、LE-002 晉升
LE-001 → research-claim-check 技能 + registry 存取日欄；LE-002 → glossary.md。

## [2026-12-10] query | 抵押部位、機構信用與付款履約

重查 Aave、Morpho、Clearpool、Credora、Maple 的公開方法和有日期的市場觀察，見[借貸協議風險方法](research/lending-risk-methods.md)。

## [2026-12-10] decision | 主体、仓位及签发边界

新增[主体与仓位证据规则](research/subject-and-position-evidence.md)，确定注册子地址、资产和债务的适用范围，明确签名报告与可更新凭证的先后顺序。

## [2026-12-12] research | 地址收付复核案例

按完整对手地址复算归档数据，记录[收付顺序和业务归因的证据边界](research/address-evidence-review.md)。

## [2026-12-13] query | 赏金归属与批量发放

核对[第一期公告与两笔窗外付款](research/bounty-payment-evidence.md)，记录嵌套付款地址的覆盖缺口 LE-008。

## [2026-12-14] ingest | 地址报告、接收验证与自愿关联
新增 [复查](research/passport-v2.md) 与 S-0044 至 S-0047。修订批量解码基线，记录单节点限制。产品首期采用文件验签，链上读取另需实际消费方。

## [2026-12-14] decision | 聚焦地址与 Agent 使用地址的链上行为评估
结合 [S-0048] [S-0049] [S-0022] 补充方法来源，区分地址评估和逐条 Agent 归因。详见 [评估方法](research/agent-address.md)。

## [2026-12-18] query | Meta Earth 的应用授权和 Agent 地址
补充[地址与 Agent 行为评估](research/agent-address.md)的 Rillo、Guardian 测试网案例和身份登记适用范围。[S-0051] [S-0053] [S-0057] [S-0060]

## [2026-12-18] decision | 应用授权与协议行为分开核验
[2.3 实测与操作](../docs/risk-passport/protocol.md)沿用 [Agent 地址研究](research/agent-address.md)。用交易发生时的授权记录解释 Rillo 与 ME Guardian 的角色。ERC-8004 仅作外部登记对照。协议执行分与原地址分分开复算，无独立见证不产生 Agent 分。

## [2026-12-18] query | 复核付款占比和策略预期
[评分口径复核](research/agent-address.md#付款结果策略核验与-agent-归因)对照 Guardian 产品需求和选定的演示记录。付款占比只描述请求结果。协议决策按预期核验，Agent 需另有归因依据。[S-0057] [S-0066] 本次未变更已签发报告或计分实现。

## [2026-12-18] query | 机构 Agent 代购与收款归属
[支付方案与证据](research/agent-pay.md)比较机构月结、原生转账、按次报价与自愿凭证。复查同额付款、公开未付费响应和可用网络，分开核验机构授权、真实到账和交付状态。仅研究，未开通收款。[S-0038] [S-0067] [S-0070] [S-0076]

## [2026-12-20] lint | 机构查询与原单
更新[错题本 LE-025](lessons/LESSONS.md)和[机构验收步骤](../.agents/skills/verify-spec2ship/features/address-checkout.md)，分别记录链上取数、月结与模拟结算的验证范围。[S-0070]

## [2026-12-20] lint | HARBOR 测试网演示
[错题本 LE-027 至 LE-030](lessons/LESSONS.md) 记录演示镜像的运行用户、公开地址配置、视频逐段对时和媒体文件格式。[本次实测](../submission/README.md) 单列公开测试网结算与本地自动化验证。

## [2026-12-20] lint | 云端测试网监测
[调度与真实运行记录](lessons/LESSONS.md) LE-031。双协议公开进度与机构订单状态分别验证，启动后先补齐 ME Guardian 的历史区块。

## [2026-12-20] lint | ME 测试资产与签收检查
[错题本 LE-032](lessons/LESSONS.md) 和 [P35 结算验收](../.agents/skills/verify-spec2ship/features/me-x402.md) 分开记录真实地址查询、临时链支付、ME 节点只读执行和公开交易确认。

## [2026-12-20] lint | 云端结算切换
[错题本 LE-033](lessons/LESSONS.md) 记录滚动发布期间旧写入和签名前中断的验收要求。

## [2026-12-20] lint | 参赛材料与原单
[错题本 LE-034](lessons/LESSONS.md) 记录切换结算网络后对照原单、演示和公开凭据的做法。

## [2026-12-21] lint | 测试网评分登记与撤销
[错题本 LE-035](lessons/LESSONS.md) 记录历史借贷判断、当前状态和节点读失败的区别。

## [2026-12-21] lint | 真实还款与评分更新
[错题本 LE-036](lessons/LESSONS.md) 记录同区块发布和撤销、独立报告与机构签收的判断边界。
