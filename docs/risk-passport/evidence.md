# 数据来源、回放与商业验证

> [2.7 测试网历史追赶](monitoring.md) · 临时月结机构从 Rillo 第 5,792,424 块和 ME Guardian 第 5,769,479 块建立原单。只读核对还款、付款拦截与撤权，机构 Agent 在本机核验签名。不得把历史交易当成本轮新发交易。

> [2.6 报告状态](lifecycle.md) · 使用已成交的 P21 测试网原单做文件与在线状态核对。不同评分、更正、续购和撤销均在独立测试库使用合成变化演练。不得将这些演练记录当成地址真实发生的后续行为，或据此推断机构付费意愿。

> [2.4 四维评分与场景核对](protocol.md) · 本轮测试网读取、固定样本、逐笔复算及原始来源均见链接。三个付款场景与地址评级各有独立范围。

[需求](PRD.md) · [设计](architecture.md) · [运行](verification.md) · [来源登记](../../knowledge/sources/registry.md)　｜　复核日 2026-12-14

## 数据从哪里来

| 来源和用途 | 如何复核 | 不能据此声称 |
|---|---|---|
| [ME 架构](https://docs.mec.me/docs/advanced-developer-topics/overall-architecture/) 与 [JS SDK](https://docs.mec.me/docs/development-guides/developer-guide/js-sdk/) | Hub 地址和网络分开存储。按 getMeIdByAddress、getMeIdBySubAccount、getMeIdByDid 核对登记方向及时间 | 机构 KYB、历史上一直控制、所有钱包或 Agent 归一 |
| ME Hub Cosmos REST，历史回放使用第三方 118.175.0.247 端口 11317 | /cosmos/base/tendermint/v1beta1/blocks/latest 固定高度，/blocks/{height} 取原交易，/cosmos/tx/v1beta1/txs 取候选、事件与交易回执。[采集代码](../../scripts/collect-activity.mjs) | 该节点 HTTP 未认证，不用来发送敏感查询。未核实归档保留期、费率、运营方、独立性或 SLA。生产另配可信归档端点 |
| [ME Explorer](https://explorer.mec.me/) | 原交易定位和显示标签。以区块、消息、事件核对实际动作，原链接失效仍可用哈希回查 | 浏览器标题正确、付款业务用途或另一独立数据源 |
| [赏金公告](https://www.mec.me/en-US/govern-announcement/meta-earth-bug-bounty-phase-1-successfully-concluded) | 计划窗口为 2026-07-08 至 07-17。尚缺主办方确认的发放哈希、地址及应付清册 | 两笔 Monthly Rewards 属于第一期赏金，或已查到真实发放人 |
| [HARBOR](https://www.mec.me/zh-TW/hackathon/harbor) 与 [ME Grants](https://www.mec.me/en-US/me-grants) | 开发者工具与基础设施是近端方向。里程碑与付款申请提供可访谈的交接场景。应用实际消费核验状态后再主张信任基础设施价值 | 官方合作、获得资助、评委认可或市场需求 |
| 客户清单、受信发行者渠道、签名版本记录 | 分别负责应付对象、发行者身份、有效版本。保留来源和授权，清单行以随机业务 ID 对应，默认无需提供 | 以链上交易反推合同义务、签名人天然可信、历史副本永远有效 |
| [EIP-712](https://eips.ethereum.org/EIPS/eip-712)、[ERC-1271](https://eips.ethereum.org/EIPS/eip-1271)、[ERC-5192](https://eips.ethereum.org/EIPS/eip-5192)、[ERC-8498](https://eips.ethereum.org/EIPS/eip-8498) | 对照签名、合约签名、锁定发现和状态机，技术选择见[架构](architecture.md) | 当前已部署或草案已稳定 |

## 已测证据与反例

| 对照 | 实测结果 | 复核价值 |
|---|---|---|
| [1.4 固定窗口](../../web/client/指定地址风险护照.html) | 600 块，20 笔原生收付，转出 11、转入 9 | 用相同文件核验主体、签名、证据与 PDF。不能称为全部历史 |
| [13,750,341](https://explorer.mec.me/en-US/transactions/20BEA6F782A966427F4095AA4D42CC4FB58A666C7ED92DB1708DEFC09C0747AD?netType=hub) | 1 笔交易、300 条单发、300 个确认输出，共 300,000,000 umec | 按交易行计数只看见 1 笔 |
| [14,268,260](https://explorer.mec.me/en-US/transactions/B3B3FDAD27034AA9B81A8772522CD1CB03F1DDE680FCB5C30C24499E4E24A3EE?netType=hub) | 1 笔交易、1 条批量消息、300 个确认输出，亦为 300,000,000 umec | 旧规则嵌套漏项为 0，新规则逐输出核实。Excel 展开同样能得到 300，付费点须另测 |
| 质押历史重放 | 原先已读 19 条中 13 条确认，另 6 条在规则 2.1 逐条补核。原快照 5 个索引有缺口、4 个候选块缺失 | 6 条均回到同一高度和交易，不改写旧版。不能将 19 当作全历史分母 |

**可复查样本**　以下按区块逐笔重读，消息序号从 0 起。抽样不是随机总体抽样。单节点复现不等于双源实证。

| 高度 | 消息 | 动作 | ME Hub 交易 |
|---:|---:|---|---|
| 12259818 | 0 | 取回定期质押 | [91B7CBB83892…](https://explorer.mec.me/en-US/transactions/91B7CBB83892571AB5A3BEC08D5C70106DF8150EC11E0A3F61162D62988A11BE?netType=hub) |
| 15769055 | 0 | 取回定期质押 | [AFCA3E548B8E…](https://explorer.mec.me/en-US/transactions/AFCA3E548B8E414248C1A35C74E7A70CEA51FF4A090F760CCCCC32979E526061?netType=hub) |
| 15769063 | 0 | 取回定期质押 | [AA27B48E0E5F…](https://explorer.mec.me/en-US/transactions/AA27B48E0E5FC3391DD3F38A7181A8E66E30219D10D34320CE621E794C29B308?netType=hub) |
| 15769088 | 0 | 委托质押 | [3D1C88655512…](https://explorer.mec.me/en-US/transactions/3D1C88655512887DF8C8C5FC0271C9C45D61E5CC89B30D9563A9EA5833768226?netType=hub) |
| 16476956 | 0 | 取回定期质押 | [AB51D3AE0841…](https://explorer.mec.me/en-US/transactions/AB51D3AE08417FFCCCEC68D3073CBE37DC1026A03B82DFABE5D276CD87F5915C?netType=hub) |
| 16476962 | 0 | 取回定期质押 | [3080A7490FEB…](https://explorer.mec.me/en-US/transactions/3080A7490FEBCB16C24788CCF9C114343713711E17061AA924E32A641A48D576?netType=hub) |

<a id="pilot"></a>
## 商业试验与停止条件

**目前判断**　工程可做，适合定向试点。公开资料支持存在复核场景，尚无已验证买单客户、可引用的节时比例和复购率。只有查余额、统计笔数或单笔浏览需求时，免费工具足够。

1. 找 3 个有交接需求的独立团队，每家至少一位经办人、一位复核人和可确认预算的负责人。收集过去实际退补的原因及工时，要求脱敏样本。若拿不到官方赏金映射，改用客户自行确认的已结批次并明示名称。
2. 首轮每家两组难度相近的真实任务，涵盖批量、重复对手、失败、非资金行为、无法归属和旧版。给双方同样的地址、窗口、业务材料和原始数据权限。A 用 Explorer + Excel，可用已有公式及导出；B 用报告及验证器。交叉顺序、轮换材料以减少记忆偏差，准备、等待、复核、退补时间分列。
3. 两名独立人员事先以原交易、回执及经授权的清单建立答案。不确定项答案为待核，有分歧交第三人裁定。隐藏方法标签后评分。保存匿名 taskId、方法、起止时间、人工分钟、误归、漏项、错版、待核、复查轮次和报价结果。按团队列配对时间差及中位数，分母为可裁定项，未知被误判另列。
4. **建议试验门槛，尚未达到**。任一错归付款、错误放行撤销版或把未知记成功，先修复再重测。复核准确性不减，至少两家人工时间降低 30% 或消除可重复的重大误判。两家按覆盖成本的价格实际付费，至少一家在 60 天内复购，才扩展订阅。时间和准确性均无改善则停止该场景，只有一次性需求则保留按次服务。
5. **定价模型**。每份成本 C = 节点请求与重试 + 计算存储 + 人工复核分钟 × 含税时薪 / 60 + 重签与客服 + 分摊固定费用。毛利率 = (实收 − C) / 实收。假设复核 20 分钟、时薪 ¥120、其他成本合计 ¥20，C 为 ¥60，目标毛利 40% 时最低报价 ¥100。若客户只省 10 分钟、时薪相同，节时价值仅 ¥20，单靠节时不值得购买。以上均为假设。首批逐单记录请求数、墙钟耗时、人员耗时、对账争议和收款，未知成本不得填零。
6. **链上单列预算**。部署按采用量分摊，每次写入按实际 gasUsed × 有效 gas 单价加运营和审计成本计算。Anvil 数据仅检验流程。合作方能用签名状态服务满足要求时停止 SBT 开发。至少一家真实应用演示同交易拒用旧版、书面确认预算与公开风险后，才申请测试网试点。

内部沉淀类型字典、角色判定、证据缺失、修订原因和回归向量。两个独立样本复现同一问题并复核后，可准备只含公开哈希、版本和期望结果的生态反馈。这是内部质量门槛。治理提案资格和流程须另查当期官方渠道，不自动上报任何客户数据。
