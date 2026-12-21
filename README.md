# Spec2Ship

## Risk Passport for Meta Earth

Review a borrower's repayments or check how a vault handled a payment request. Each report links the outcome to public Meta Earth testnet records. Institutions can order a signed English report for a specific address or set of transactions and verify the files offline.

**[Live English demo](https://spec2ship-passport-m85o.onrender.com/)** · [Project overview, video and testnet purchase](submission/README.md) · [Local checkout guide](docs/risk-passport/institutional-checkout.md)

**[Lending assessments](https://spec2ship-passport-m85o.onrender.com/assessments.html)** · An approved lender can request a first assessment by contract. Check the public threshold decision, retrieve a signed private result or opt into 24 hours of monitoring. [Integration and verification](docs/risk-passport/assessments.md).

**[Live score feed](https://spec2ship-passport-m85o.onrender.com/feed.html)** · Follow a real Rillo testnet repayment from 85.8 to 88.2. [Check the contracts and signed notices](docs/risk-passport/feed.md). This public historical replay has its own report ID. Personal publication requires wallet consent.

**[Archived registry demo](https://spec2ship-passport-m85o.onrender.com/registry.html)** · A sample lender checked two opt-in synthetic scores and stopped accepting the second after revocation. [Verify the eight ME testnet transactions](docs/risk-passport/registry.md) with `npm run registry:verify`. No loan was issued.

The [hosted workbench](https://spec2ship-passport-m85o.onrender.com/institution.html) charges 0.01 RPTEST per report via x402 on Meta Earth EVM testnet. The institution signs locally. See the [checkout and recovery guide](deploy/harbor/README.md#settle-and-recover).

With Node.js 24 and Chrome installed, run `npm ci` and `npm start`. Open [the English site](http://127.0.0.1:4173/) to inspect Rillo and ME Guardian examples without a wallet. For the institutional workbench use the [PostgreSQL setup](docs/risk-passport/institutional-checkout.md#try-a-purchase). The demo runs locally and uses test signatures.

## 中文资料与历史版本

> [2.8 测试网持续观测与接管](docs/risk-passport/observation.md) · [离线观测页](web/observation.html) · `npm run verify:soak`。24 小时实测、同机主备、节点切换与异地容灾分别验收。

> [2.7 链上监测](docs/risk-passport/monitoring.md) · 监测 Rillo 与 ME Guardian 已购报告，自动重算、签名通知、断线补读与多进程接管。运行 `npm run verify:monitor`，测试网实测另用 `npm run monitor:live`。

> [Risk Passport 2.6 · 已购报告服务](docs/risk-passport/lifecycle.md) · 机构 Agent 在线核验、评分变化通知、同范围免费更正与撤销。扩大观察期仅按需报价。已有测试库运行 `npm run commerce -- migrate` 后重启。验收用 `npm run verify:lifecycle` 和 `npm run verify:lifecycle:ui`。

> [Risk Passport 2.5 · 机构采购与收款](docs/risk-passport/commerce.md) · 机构授权询价、月结与到账对账、x402 测试支付、按原单取件及验签。Node 24 + PostgreSQL 17。运行 `npm run verify:commerce` 仅回归本机流程。

> [Risk Passport 2.4 · 四维地址行为分与协议场景核对](docs/risk-passport/protocol.md) · `npm start -- 4836` → [协议工作台](http://127.0.0.1:4836/protocol.html) · `npm run verify:protocol`。从测试网样本复算 Rillo 的 88.2 分和 ME Guardian 的 3 项场景，下载配套 HTML、PDF。

> [2.2 地址执行分与 Agent 见证](docs/risk-passport/assessment.md) · `npm run workbench -- 4833` → [本机工作台](http://127.0.0.1:4833/activity.html) → 查看合成演练。

> [S1 动态交付与使用方法](docs/risk-passport/delivery.md) · 已新增地址查询后生成试阅两件套、机构双角色本地签发和状态核对。下文 S0 描述保留为历史基线。

## [Risk Passport 2.0 产品需求](docs/risk-passport/PRD.md)

Risk Passport 为 Meta Earth 生态提供可验证的链上行为数据基础设施。钱包、协议和机构可以评估指定地址的链上行为，尤其是 Agent 使用的地址。默认检索索引可查的全部历史，按四类行为核验证据，生成交互 HTML 与正式 PDF。范围缺口单列，公开凭证自愿。

[地址评估与 Agent 归因规则](docs/risk-passport/PRD.md#agent-scope) · [借贷与信用评估方法来源](knowledge/research/agent-address.md)

[架构](docs/risk-passport/architecture.md) · [来源与商业试验](docs/risk-passport/evidence.md) · [如何验证](docs/risk-passport/verification.md) · 离线核对样本 `npm run verify:pair` · 全套本地回归 `npm run verify:product -- --chain`

## Risk Passport 客户交付版 1.4

本期报告覆盖 ME Hub 主网区块 16,476,454–16,477,053。指定地址在这 600 个区块中有 20 笔已核实收付，转出 11 笔、转入 9 笔。客户可以按行为分类查看记录，沿每条交易的链接复核链上证据。

| 从检出的仓库打开 | 用途 |
|---|---|
| [工作台入口](web/customer.html) | 默认进入本期报告，并保留 `#ledger` 等页内位置。历史案例通过 `web/customer.html?report=mainnet-pay` 打开。 |
| [交互式报告](web/client/指定地址风险护照.html) | 浏览器直接打开，可离线按类别、方向或记录编号查阅。访问链上浏览器链接时需要联网。 |
| [正式 PDF](web/client/指定地址风险护照.pdf) | 同一编号 `RP-ME-16477053-PAY` 的归档件。可在交互报告「范围与核验」中选取此 PDF 核对签名。 |

还原已交付的版本时，直接使用仓库中的两份原件即可。重新签发会产生新的签名。若要通过本地服务打开工作台，在仓库根目录使用 Node 24 运行 `npm ci`、`npm start`，访问 `http://127.0.0.1:4173/customer.html`。[试点与签发说明](docs/customer-pilot.md)

下列為舊版委託示例，僅限有指令與授權的資料集。該示例將受託轉帳的執行、授權與履約證據整理成 Risk Passport，供委託方評估 B 的同類工作紀錄。可按執行地址查詢，也可按 ME ID 彙總當時已綁定的地址。

## 運行第一個迭代

在 repo 根目錄使用 Node 24。兩個指令查同一組合成任務，逐筆展示來源、實際到帳、授權與履約結果。

```sh
node src/cli.ts --dataset demo --address wallet-b
node src/cli.ts --dataset demo --me-id id-b
```

查看已核對的 ME Hub 測試網交易摘錄：

```sh
node src/cli.ts --dataset testnet --address me1hjgw84q08gy9h09kuwl6nds5h92ggvj70w5rq7
```

[架構與 Agile 迭代](docs/passport-architecture.md) · [功能地圖](.agents/skills/verify-spec2ship/features/README.md) · [pstack 驗收入口](.agents/skills/verify-spec2ship/SKILL.md)

MetaEarth Hackathon 2026: HARBOR 參賽專案。

[機構 Risk Passport 樣板](docs/institution-passport.md) · 查看同一份盡調報告在納入第二個已登記錢包後的變化。

## 從哪裡開始讀

| 你是誰 | 先讀 |
|---|---|
| 新加入的同事 | [docs/onboarding.md](docs/onboarding.md) |
| 開一輪 Grok Bot 調研、Codex 開發與 Antigravity 驗收 | [本機 LangChain 工作流](docs/development-workflow.md) |
| AI 開發／驗證代理（GPT/Codex、Antigravity） | [AGENTS.md](AGENTS.md) |
| 想知道誰負責什麼、怎麼交接 | [docs/collaboration.md](docs/collaboration.md) |
| 想查調研結論、決策和資料來源 | [knowledge/index.md](knowledge/index.md) |
| 想知道最近改了什麼 | [CHANGELOG.md](CHANGELOG.md)、[knowledge/log.md](knowledge/log.md) |

## 授權

見 [LICENSE](LICENSE)。`.agents/skills/` 中標明來自 pstack 的技能沿用其 MIT 授權（Copyright (c) 2026 Lauren Tan）。

## Solidity / EVM 第一版

在 Node 24 和 Foundry Anvil 环境中运行：

```sh
npm ci
npm run evm:build
npm run evm:demo
```

打开最后打印的 index.html，查看本地委托付款的实际回执及两种范围的 Passport。公开测试网可运行只读核验，详见[网络与部署说明](docs/evm-v1.md)。
