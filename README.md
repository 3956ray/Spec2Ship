# Spec2Ship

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
