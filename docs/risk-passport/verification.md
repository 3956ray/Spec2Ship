# 验收与操作手册

> [P36 机构采购与云端 ME 结算](../../.agents/skills/verify-spec2ship/features/hosted-me.md) 检查原单签发与再次下载。

> [P34 云端监测](../../deploy/harbor/README.md#cloud-observation) 和 [P35 ME 测试网支付](../../scripts/me-payment/README.md) 分别验收。公开进度、机构签名状态、临时链结算和公开交易回执分开保存。

> [P32 / P33 英文官网与指定范围采购](institutional-checkout.md) · 英文工作台支持实时查询和归档样本。用 `npm run verify:portal` 和 `npm run verify:checkout` 检查采购、签发与恢复。

> [2.7 链上监测](monitoring.md) · 合并验收新增 P25-P27.log。使用 `npm run verify:monitor` 验证过期租约、事务回滚和恢复。公网另运行 `npm run monitor:live`。

> [2.6 已购报告验收](lifecycle.md) · `npm run verify:product -- --chain --commerce` 增加 P22-P24.log。独立运行 `npm run verify:lifecycle:ui` 核对签收两件只记一笔账、新报价不自动确认和撤销后的手机视图。报告在离线校验和在线状态服务中的有效性分别记录。

> [2.5 机构采购验收](commerce.md) · `npm run verify:product -- --chain --commerce` 生成 P18-P21.log。数据库回归采用模拟支付，只读回查历史测试网实付须另附链上凭证和独立保留的买方报价。

> [2.9 双语提交报告](../../.agents/skills/verify-spec2ship/features/english-reports.md) · 运行 `npm run reports:package -- --out tmp/report-example`，打开 `en/index.html`。导出前保留完整快照，验签清单留在独立目录。

> [2.4 四维评分与场景核对](protocol.md) · 运行 `npm run verify:protocol`。依次检查 P14 身份、P15 历史授权、P16 业务结果和 [P17 评分与拦截](../../.agents/skills/verify-spec2ship/features/behavior-score.md)。单独记录在线采集、页面和 A4 实测。

> [2.2 地址执行分与 Agent 见证](assessment.md) · `npm run workbench -- 4833` → [本机工作台](http://127.0.0.1:4833/activity.html) → 查看合成演练。

> [S1 动态交付与使用方法](delivery.md) · 已新增地址查询后生成试阅两件套、机构双角色本地签发和状态核对。下文 S0 描述保留为历史基线。

[产品范围](PRD.md) · [架构](architecture.md) · [样本与来源](evidence.md) · [功能验收地图](../../.agents/skills/verify-spec2ship/features/README.md)

## 1　接收人现在可以做什么

**Agent 场景验收**　当前按地址执行同一套查询，不靠标签改变行为分类。[P12 验收](../../.agents/skills/verify-spec2ship/features/agent-assessment.md) 覆盖以下条件。独立 Agent 评分仅处理显式提供的双签证明。P14 至 P16 自动识别已支持的应用角色并回放授权，分别展示业务结果与地址分。

| 样本 | 应有结果 |
|---|---|
| 无授权凭据的 Agent 标签，或仅有当前地址签名 | 可以签发地址报告，历史操作归因未知 |
| 两个 Agent 共用一地址，仅一条调用同时有有效授权和独立见证 | 地址保留所有行为，只有签名匹配且处于授权范围内的操作归入对应 Agent |
| 换控前、授权撤销生效后、证明链不符或权限冲突 | 不归入该 Agent，保留地址结果与排除原因 |
| 一条成功批量消息含 300 项输出，另有被动收款 | 主动操作统计为一次，收款和输出不增加主动操作次数 |
| 只有被动收款或待核记录 | 主动执行成功率无法计算，禁止推断信用、业务履约或归属 |

已知仓库版本，Node 24，项目根目录执行。首次安装用 npm ci。核验演示文件不需私钥、钱包或节点。

```sh
npm ci
npm run verify:pair
```

期望 RP-ME-16477053-PAY、revision 1、local-demo、signedFiles 为 match。time 单独显示 future、within-window 或 expired。currentStatus 为 unverified，decision 为 manual-review。退出 0 仅表示签名、字节与指定范围匹配。退出 1 时拒绝。样本签发者及 HTML 摘要固定在[核验脚本](../../scripts/verify-pair.mjs)，需信任取得代码的渠道。不能从来件自己提取可信签发者再验证自己。

手工体验可打开已知的 [HTML](../../web/client/指定地址风险护照.html)，搜索 T02，展开收款角色及证据。进入「范围与核验」选择[配套 PDF](../../web/client/指定地址风险护照.pdf)。核对通过也不代表最新。未知来件先用 CLI 核对，避免执行网页。互换文件、修改字节、换签发人等负例由测试自动执行。

对符合相同 1.4 内嵌结构的另一组文件，先通过独立的受信渠道取得下列变量。必须同时提供所有参数。用途严格按原订单设置，不得用样本代替试点。另对照返回的 revision、receiptDigest 与管理方当前版本记录。

```sh
npm run verify:pair -- --html "$HTML_FILE" --pdf "$PDF_FILE" \
  --issuer "$TRUSTED_ISSUER" --subject "$ADDR" --network me-chain \
  --id "$REPORT_ID" --purpose "$PURPOSE" --htmlSha256 "$TRUSTED_HTML_SHA256"
```

机构内部已有目录型 JSON、receipt 和 PDF 使用[本地签发和撤销工具](../local-report-issuance.md)，其状态退出码与本命令不同。目前通用在线最新版本查询尚未交付。

## 2　经办人查任意地址

授权可用的 ME Hub Cosmos REST 根地址填入 ME_PRIMARY，敏感查询只用已批准节点。在项目根目录启动，打开 [本机查询工作台](http://127.0.0.1:4831/activity.html)。静态双击只能打开样本，实时查询需要服务。只填地址即可按全部历史事件索引检索。按客户要求再填 UTC 日期，或精查 1–30 块。

```sh
SPEC2SHIP_ME_NODE="$ME_PRIMARY" node web/serve.mjs 4831
```

命令行回放公开批量案例，输出路径必须尚不存在。去掉 --from 和 --through 即为默认历史，按日可改用 --from-date 2026-08-01 --through-date 2026-08-01。大户建议先测单块。下列产生内部证据和活动数据，尚不能直接生成任意地址的签名两件套。

```sh
ADDR=me1wk22ffya5nzt49am6we2zmrsrxu7425cuquf48
node scripts/collect-activity.mjs --node "$ME_PRIMARY" --address "$ADDR" \
  --from 14268260 --through 14268260 --out "tmp/check-$(date +%s)"
npm run verify:nodes -- --primary "$ME_PRIMARY" --secondary "$ME_SECONDARY" \
  --address "$ADDR" --from 14268260 --through 14268260
```

预期 1 笔交易、1 条消息、300 个输出。两个独立运营方地址需分别取得。双源命令只查固定高度。matched 为 0，conflict 或 unverified 为 2，输入或执行错误为 1。结果字段 independence 始终待外部验证。缺历史权限先换可信归档源，保留失败清单。不要将部分结果改为完整。

## 3　开发和独立验收

Node 24、Python 3.9+、npm ci。链实验另需 PATH 中有 Anvil。无需真实账户或代币。

```sh
npm run verify:product
npm run verify:product -- --chain
# 可独立执行受影响的路径
node --test tests/history.test.mjs tests/receiver.test.mjs tests/release-activity.test.ts
npm run verify:link
```

product 每次建立新的 .agents/skills/verify-spec2ship/evidence/product-* 目录，逐项保存日志和 summary.json。失败即停，检查最后一项日志，修复后换新目录重跑。链实验打印本机合约、交易哈希和 gas，进程结束释放链。未带 --chain 不测 P10。完整命令也不检查公网独立性、正式部署、人工体验或付费意愿。

## 4　可追溯验收表

| 需求 | 现在可重跑 | 发布前必须补验 |
|---|---|---|
| RP01 | P8 history、release-activity 测日期、全历史和连续窗口 | 实机取消、切换、长历史恢复与时区边界 |
| RP02 | P8 分页、重复、旧数据逐条回退、空总数 | 节点裁剪及多万条断点恢复，校核重跑无重复 |
| RP03 | P8 批量及 P9 两种质押负例，activity-classification | 实际两种 300 输出、重复对手与未知类型在动态两件套一致 |
| RP04 | receiver.test.mjs 注入匹配、冲突和不可达响应 | 两家归档节点实测，故意缺块时禁止自动确认 |
| RP05 | P7 release:verify、client-delivery、P9 固定样本 | 新地址批量及非资金数据完整生成，手机 390px、离线、外链失效、PDF 全页目视检查 |
| RP06 | P9 文件与签发人，P22–P24 已购订单在线状态、更正、撤销提醒与防回退 | 生产信任目录、密钥轮换、多机共享版本记录及灾备恢复 |
| RP07 | P5 subject 与 passport 既有归属样本 | 无登记、主子账户换绑、失联均不误并，第三方不可代领 |
| RP08 | 证据摘要、部分标志及本地更正测试 | 权限隔离、脱敏、双人复核、客户接受缺口与删除演练 |
| RP09 | payment-review 与 refund 仅作历史对照 | 新清单一对多、部分到账、重复抵账、币种不符和真实二次收件 |
| RP10 | kb_lint、案例索引与规则回归 | 异议分人重放、旧规则定位、公开包去敏复查 |
| RP11 | P10 未领取、越权、替换、重放、到期、撤销 | 测试网双侧证明、跨链重放、拒领、换控、隐私与标准兼容性 |
| RP12 | P10 matches 拒绝旧版及撤销版，P22–P24 本机机构 Agent 复核状态、订阅与补读 | 第三方应用端到端执行，核实采用回执、撤销传播和合约故障拒绝 |

发布记录必须列出代码版本、样本与规则版本、操作人和独立复核人、通过项、失败项、未测项与回退方案。未做的业务验证不沿用技术测试结果。流程见 [LangGraph 协作](../development-workflow.md)。

## 5　2026-12-14 验收记录

- LangGraph 轮次 rp-product-v2-1214。Grok Bot 指出单纯计数已有免费替代，签名交接和版次复核需用真实买方验证。Antigravity 独立复跑 history、receiver 共 13 项及 verify:pair，检查六笔本地链交易日志，结论限 S0。两方的建议不计为客户访谈。
- 本机完整运行通过 8 个检查步骤，含 66 项自动测试、14 份冻结报告重放、类型和知识库检查。1.4 演示文件摘要及签名匹配，当前版本状态仍待核。再次以工作台精查 15,769,088，高度内命中一条委托质押，证据 SHA-256 复算一致。
- pstack 对照 cursor/plugins 提交 0a7e681e52d45436846fd182ca728e7d5b5f7435，六项上游技能与许可证内容相同。更新固定版本、项目功能页和运行入口。CI 配置增列重放、两件套与本机链验证。远端 CI 尚未执行。
- 未通过上线验收的范围见表中最后一列。当前结论允许进入 S1 开发。

## 2026-12-20 测试记录

- 13:01 和 13:03 UTC 的公开检查中，Rillo 与 ME Guardian 均为 watching，高度从 5949152 推进至 5949176。原购 Rillo 订单单独验签，监测高度同步推进。两次均未出现新的自然交易，未触发评分变化通知。
- 本轮 25 组回归通过。独立 Review agent 在首轮发现交易回滚及提交前掉线两项问题，修正后重新执行数据库回滚测试、模拟原授权查找、无参数 Anvil 采购及重复取件，均通过。实查 Rillo 共 17 条记录。公开 ME 节点上的 eth_call 模拟通过。
- [P38](../../.agents/skills/verify-spec2ship/features/score-feed.md) 与 [P39](../../.agents/skills/verify-spec2ship/features/feed-monitor.md) 用 `npm run verify:feed` 验收两个高度及发布恢复。[P40](../../.agents/skills/verify-spec2ship/features/feed-check.md) 用 `npm run feed:verify` 比对链上数据和签收回执。
- [P37](../../.agents/skills/verify-spec2ship/features/score-registry.md) 用 `npm run verify:registry` 跑本地链，再用 `npm run registry:verify` 只读验证公开回执和撤销状态。
- P35 的本地结算与公开节点只读调用分开记录。真实付款需独立提供交易回执。此前 HARBOR 的 Base Sepolia 付款不计作 ME 付款。

## P41–P44 · 机构授权与借贷回调

[功能地图](../../.agents/skills/verify-spec2ship/features/README.md)列出四项验收。联合本地回归使用 Anvil、PostgreSQL，命令为 `npm run verify:assessment`。读链用 `npm run assessment:verify`，网页用 `node scripts/assessment/browser.mjs`。记录订阅实际截至时间、最新成功扫描、是否发生真实变化及回调版本。[合约、费用与操作边界](assessments.md)。
