# Spec2Ship

## Risk Passport 客户交付版 1.4

本期报告覆盖 ME Hub 主网区块 16,476,454–16,477,053。指定地址在这 600 个区块中有 20 笔已核实收付，转出 11 笔、转入 9 笔。客户可以按行为分类查看记录，沿每条交易的链接复核链上证据。

| 从检出的仓库打开 | 用途 |
|---|---|
| [工作台入口](web/customer.html) | 默认进入本期报告，并保留 `#ledger` 等页内位置。历史案例通过 `web/customer.html?report=mainnet-pay` 打开。 |
| [交互式报告](web/client/指定地址风险护照.html) | 浏览器直接打开，可离线按类别、方向或记录编号查阅。访问链上浏览器链接时需要联网。 |
| [正式 PDF](web/client/指定地址风险护照.pdf) | 同一编号 `RP-ME-16477053-PAY` 的归档件。可在交互报告「范围与核验」中选取此 PDF 核对签名。 |

还原已交付的版本时，直接使用仓库中的两份原件即可。重新签发会产生新的签名。若要通过本地服务打开工作台，在仓库根目录使用 Node 24 运行 `npm ci`、`npm start`，访问 `http://127.0.0.1:4173/customer.html`。[试点与签发说明](docs/customer-pilot.md)

Spec2Ship 將受託轉帳的執行、授權與履約證據整理成 Risk Passport，供委託方評估 B 的同類工作紀錄。可按執行地址查詢，也可按 ME ID 彙總當時已綁定的地址。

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
