# Risk Passport 2.4 · 地址行为分与协议场景核对

**面向钱包、协议和机构的审阅者。** 先确认交易涉及谁，再看当时权限与实际业务结果。以 ME Guardian 为例，三笔请求都成功上链，只有第一笔付款执行。另两笔分别因收款地址不符和授权撤销而被拒。这个差异决定了客户应当复查哪笔交易。

## 操作方式

在 Spec2Ship 根目录使用 Node 24，首次检出执行 `npm ci`。离线回放无需节点，生成 PDF 需 Chrome，可用 `CHROME_BINARY` 指定浏览器文件。运行 `npm start -- 4836`，打开[协议工作台](http://127.0.0.1:4836/protocol.html)。也可从[地址工作台](http://127.0.0.1:4836/activity.html)进入。

1. 选择快照，或在实时查询中选 Rillo 并输入 ME Hub 测试网地址。ME Guardian 使用同一金库、授权编号和签名方的付款请求哈希，网页一次 1 至 20 笔。实时查询示例可一键填入，点击查询才联网。
2. 查看角色、计分范围、成功和拒绝。生成交互报告与 PDF。向同一客户交付该组的 HTML 和 PDF 两个文件，保留原文件名。内部核验清单单独保管。
3. 在报告内查 T 编号、哈希或地址，点开查看请求、实际结果和证据。可在本机选择配套 PDF 核验。需要独立复算时使用可信渠道取得的核验清单。试阅件采用一次性本地签名，签名匹配与最新有效状态各自显示。
4. 独立查看外部登记时先配置 ERC-8004 节点。查询由经办人明确提供的编号，只读持有人和收款地址。在实时查询中填写外部编号可将该登记快照随报告签署。登记与本次操作的关系单独说明。

## 2026-12-18 实采与回放

| 观察对象 | 测试网范围 | 分母与结果 | 交付给客户的主结论 |
|---|---|---|---|
| Rillo 借款地址 `agent` | 索引截至 5,910,623，共 17 笔 | 接受授权 2 次、成功借款 7 次、自行还款 6 次。另有 1 笔收款、1 笔冻结拦截 | **88.2 / 100，B 级**。两笔逾期后结清 |
| Rillo 额度管理 `rillo` | 截至 5,910,626，共 9 笔 | 4 次设置、3 次解除额度限制，另有 2 次收款 | 操作执行 7 / 7 成功，仅一项可评 |
| Rillo 维护 `keeper` | 截至 5,910,628，共 6 笔 | 2 次标记违约、2 次自动还款，另有 2 次收款 | 操作执行 4 / 4 成功。T06 实际自动还款，借款人的逾期不计入维护地址 |
| ME Guardian 签名方 `guardian` | 3 笔指定请求，最后一笔在 5,769,575 | 金库应放行 1 笔、应拦截 2 笔。误放 0，误拒 0 | **所选场景 3 / 3 符合**。不对签名地址或自主 Agent 评级 |

本轮从公开节点重新取得三组 [Rillo 快照](../../fixtures/protocol/p17)及 [Guardian 的三笔请求](../../fixtures/protocol/guardian.json)。后者与原始存档逐字节相同。观察截止时间取链上区块时间。重跑相同交易不会增加样本量。工作台使用本轮固定快照，实时查询的截止高度可变化。

## 四维地址行为分

**规则 `rp-behavior/2` 只描述本地址在已解析协议中的行为。** 先按角色确定可归因操作，再分项统计。签名、发交易、决定是否付款和实际收到款项可以由不同地址完成。

| 维度 | 权重 | 分子 / 分母 | 设计依据 |
|---|---:|---|---|
| 操作执行 | 25% | 成功主动操作 / 结果确定的主动操作。被动收款、明确冻结拦截单列，普通执行失败保留在分母 | 反映操作完成情况，高频普通成功的贡献有上限 |
| 授权遵守 | 30% | 有效授权的借款 / 可对照当时授权的借款。检查授权方、接受、撤销、有效期和单次金额 | 识别是否在授权范围内使用额度。仅核单笔，未重建并发余额上限 |
| 资金与借贷 | 30% | 按时自行结清的借款 / 本地址借入且可配对的自行结清借款。按借款笔数，逐笔核本金、费用、实付、余额、到期时间和结清事件 | 验证借贷中有实际到期日的结果。金额大小和未观察到的还款不作推断 |
| 风险行为 | 15% | 有效授权下，申请收款地址与核准地址一致的请求 / 有独立核准地址可对照的请求 | 只覆盖收款人一致性。地址差异提示复核，动机未知。当前 Guardian 仅提供指定样本，保留观察数，不用于综合评级 |

每项均为符合比例 × 100。**总分 = 100 × Σ（基础权重 × 原始符合比例）÷ 适用权重之和**。最后截取一位小数。完全没有该类业务时移除其权重，发生业务却缺少必要证据时停止综合评级。选择 30/30/25/15 是为了提高授权和还款在同一次审阅中的影响，并限制较窄的收款人信号。这是明确的产品规则，尚未用生产违约数据校准。

**评级条件**　至少 3 项、适用权重至少 70%、每项至少 3 条。跨项以交易哈希去重，至少 10 笔，覆盖至少 2 个 UTC 日期。减少单一动作、小样本与单日集中操作的影响，不承诺每笔都相互独立。存在索引缺口、关键记录待核、明确借款授权冲突或误放时只列事实及需复核项。按未舍入的比例分档，A 为 95 至 100，B 为 80 至不足 95，C 为 70 至不足 80，D 为 60 至不足 70，F 为低于 60。缺少评分时不显示字母。签发时使用 `rp-behavior/1` 的历史文件继续按 A、B、C 三档验证。等级用于同一范围下分层审查，不预测违约概率。

**Rillo 复算**　执行 15/15，授权 7/7，资金 4/6，风险行为不适用。共 15 笔去重计分交易，可用权重 85%。计算为 `100 × (25 × 15/15 + 30 × 7/7 + 30 × 4/6) ÷ 85 = 88.235…`，显示 88.2。实际权重约为 29.41%、35.29%、35.29%。T11 和 T12 对应 #12、#13，均已逾期结清。T03 借款 #3 未匹配本地址自行结清，不推断为欠款。T13 链上调用失败，冻结拦截符合演示预期，未扣执行分。

## 协议决策与 Agent 归属

用[演示验收目标](https://github.com/Abbas-Dev-786/ME-guardian/blob/95f31b1b1e7b77dc0271c8e4d1c062541caa44a9/docs/hackathon-build/prd.md)和 Rillo 冻结演示独立定义预期。[场景代码](../../src/passport/protocol/scenarios.mjs)按交易哈希与签名请求摘要匹配，结合授权时间线、核准收款人和实际事件核对。其他哈希不继承预期。错误拦截原因单列，未知项单列且不参与符合率。按同一组预期模拟全部放行会误放两笔，全部拒绝会误拒一笔。

| 所选场景 | 观察事实 | 核对 |
|---|---|---|
| T01 | 核准和申请地址一致，付款事件与金额匹配 | 正确放行 |
| T02 | 收款地址变更，金库按原因 10 拦截 | 正确拦截 |
| T03 | 区块 5,769,564 已撤权，5,769,575 提交，按原因 2 拦截 | 正确拦截，无法确定签名生成时间 |

原清单共 10 次运行，仅核对选定的三个场景。另 5 次无交易哈希，2 次虽记录付款但未通过独立区块检查。不能外推为全量成功率。独立 Agent 行为仍须 [P12 授权及逐笔见证](assessment.md)。本轮四份报告均未签发 Agent 等级。

## 版本与身份

新报告按 [四维规则](../../src/passport/protocol/behavior.mjs)生成。已签发的 2.3 版仍按 `rp-protocol/1` 原样验签复算，历史付款占比只用于复现旧结果。普通地址工作台的 P13 `rp-execution/2` 仍展示单项链上执行统计。不同范围的分数不可直接排序。

- 兼容 ERC-8004 的身份读取，采用 `链号 + 合约 + token ID + 区块哈希`。在相同区块读取合约代码、`ownerOf` 和 `getAgentWallet`，末尾复查区块哈希。只允许已配置的以太坊主网、Base 主网或 Sepolia。收款地址清空时不回填持有人。本次独立样本是以太坊主网编号 1，固定区块 26,655,104。ME Guardian 的应用编号 2 属于另一套合约。没有部署自己的登记合约，也没有把主网登记样本关联到测试网地址。

## 数据处理与边界

| 环节 | 证据与操作 | 不能确认时 |
|---|---|---|
| Rillo | 同一高度固定地址历史索引和补充授权索引。按原始交易字节核对哈希、消息位置、调用者、目标和指令，再对照同一消息的合约事件 | 未知指令或缺少唯一事件列待核。其他链和合约外动作不纳入协议结果 |
| 授权历史 | 按区块、交易位置、消息位置排列。借款额度在 5,779,961 发出，5,779,963 接受，5,780,256 撤销，5,788,665 重开，5,788,666 再次接受。三笔授权方事件仅补充时间线 | 处理到期、接受时限和重开。缺失记录保留缺口。清晰标出可匹配的七次授权借款 |
| ME Guardian | 校验外层 EVM 交易和 EIP-712 请求签名。对齐区块清单、历史金库、授权合约、请求摘要和回执。登记 5,686,043，撤销 5,769,564，拒付 5,769,575 | 同块按交易顺序区分。无法定位变更时区块末状态单列。历史金库或签名有冲突则中止。挂起付款待核 |
| 签发与复算 | 原始来源、业务结果、归因和分数进入 `spec2ship/protocol-pair/2`。核对 HTML 摘要、EIP-712 签名、PDF 摘要和冻结数据后重新解析 | 只支持本地试阅。单节点观测不提供独立共识证明。无第三方背书、生产级撤销服务或生产部署 |

目前解析范围限定在 [配置中的两个测试网部署](../../src/passport/protocol/config.mjs)。Rillo 检索索引可查的历史，不保证全链无遗漏。金库只接收所选的直接付款请求，不自动枚举地址历史。两者结果不适合跨业务排名。新增部署需先固定网络、合约和 ABI，提供带区块及回执的回归样本。

## 复跑与复核

```sh
npm run verify:protocol
npm run protocol -- --sample agent
npm run protocol -- --sample guardian --out tmp/guardian-review
npm run deliver -- check --pair tmp/guardian-review/客户交付 --trust tmp/guardian-review/trust.json
npm run assess -- --pair tmp/guardian-review/客户交付 --trust tmp/guardian-review/trust.json
```

在线读取只用公开测试网和外部登记节点。每次保存选择新路径。若节点不支持历史区块读取，保留缺口或停止核验。以下命令不会使用钱包。

```sh
npm run protocol -- --sample agent --live --address me15703aqlkxhv93uacfez403hwzpn5y2883aaplt --save tmp/rillo-live.json
npm run protocol -- --input tmp/rillo-live.json --out tmp/rillo-review
npm run protocol -- --sample guardian --live --save tmp/guardian-live.json
SPEC2SHIP_ERC8004_RPC=https://ethereum-rpc.publicnode.com npm run protocol -- --id 1
SPEC2SHIP_ERC8004_RPC=https://ethereum-rpc.publicnode.com npm start -- 4836
```

外部链号由 `SPEC2SHIP_ERC8004_CHAIN` 设置，默认 1。指定其他公开付款哈希可在 Guardian 实时命令追加 `--hashes`，用英文逗号分隔。带 `--id` 的协议命令将载入外部快照，省略该参数时不查外部身份。不要将 `--input` 导入的任意来源文件作为独立可信证据。真实案例原始回放输入位于 [fixtures/protocol](../../fixtures/protocol)。[功能地图](../../.agents/skills/verify-spec2ship/features/README.md) 给出 P14 至 P17 的复核步骤。

## 可回查来源

- 身份字段与部署依据见 [ERC-8004 Trustless Agents](https://eips.ethereum.org/EIPS/eip-8004) 和 [ERC-8004 部署清单](https://github.com/erc-8004/erc-8004-contracts/blob/b9e466c250744a7e06b13dff9d3c2844ed64f825/README.md)。ME 网络与账户格式参考 [官方 JS SDK 网络与账户](https://github.com/openmetaearth/meta-earth-js-sdk/blob/29e674d4e865a75817b168d5fae9a3c4ca22879d/README.md)。
- [Rillo 授权流程](https://github.com/UEddy/Rillo/blob/8ac2eaef044442dbf658f642ff7c90ecc4ff3533/demo/runs/me170zs9ujpen38ht74f3f2rwh8d9ssz2gzw88xzwl46rjkq6438ejqnn92cu.md)、[Rillo 冻结演示](https://github.com/UEddy/Rillo/blob/8ac2eaef044442dbf658f642ff7c90ecc4ff3533/demo/runs/me170zs9ujpen38ht74f3f2rwh8d9ssz2gzw88xzwl46rjkq6438ejqnn92cu.freeze.md)、[Rillo 独立运行记录](https://github.com/UEddy/Rillo/blob/8ac2eaef044442dbf658f642ff7c90ecc4ff3533/demo/runs/me170zs9ujpen38ht74f3f2rwh8d9ssz2gzw88xzwl46rjkq6438ejqnn92cu.agents.md) 用于确定角色和交易候选。实际结果以区块消息和回执复核，例如 [ME Hub 测试网交易回执](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/19E0BAEB4324C2EACD7453C873A8660A38664E332C36C584A403644CE3B2BCE2)。
- [Guardian 演示清单](https://github.com/Abbas-Dev-786/ME-guardian/blob/95f31b1b1e7b77dc0271c8e4d1c062541caa44a9/evidence/acceptance/DEMO-01.json) 提供付款场景。按 [GuardianVault](https://github.com/Abbas-Dev-786/ME-guardian/blob/95f31b1b1e7b77dc0271c8e4d1c062541caa44a9/contracts/src/GuardianVault.sol) 和 [Guardian PolicyChecks](https://github.com/Abbas-Dev-786/ME-guardian/blob/95f31b1b1e7b77dc0271c8e4d1c062541caa44a9/contracts/src/PolicyChecks.sol) 解码并在 [ME 测试网 EVM 只读接口](https://beta-hub-8545.explorer-testnet.me) 读取区块当时的授权。
