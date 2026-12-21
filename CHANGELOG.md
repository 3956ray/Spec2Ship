# Changelog

[English README](README.md) · [中文说明](README.zh-CN.md) · [Knowledge log](knowledge/log.md)

## Unreleased

- Moved the delegation examples and local payment decoder out of `src`. Retired three earlier Rillo captures. The [report samples](fixtures/protocol/p17) and [repayment replay](fixtures/protocol/feed) still use their original records.
- Split the quick start into English and Simplified Chinese. Moved the release history here.

## 2026-12-21 · Lending assessments on Meta Earth

- Approved institutions can delegate an assessment request to an agent, pay through contract escrow and receive a threshold decision. The signed report stays private. [Contracts and recorded callbacks](docs/risk-passport/assessments.md).
- Added 24-hour monitoring for an assessment and a [public status page](https://spec2ship-passport-m85o.onrender.com/assessments.html). [Recorded walkthrough and receipts](submission/README.md).
- Connected the [score feed](docs/risk-passport/feed.md) to the registry and lender checks. A [historical Rillo replay](https://spec2ship-passport-m85o.onrender.com/feed.html) shows a repayment moving the score from 85.8 to 88.2. Publishing a personal score requires consent.
- The earlier [registry demo](https://spec2ship-passport-m85o.onrender.com/registry.html) used synthetic scores to demonstrate publication, updates and revocation. [Verification guide](docs/risk-passport/registry.md).

## 2026-12-20 · Meta Earth checkout

- Switched new [hosted workbench](https://spec2ship-passport-m85o.onrender.com/institution.html) orders from Base Sepolia to x402 on Meta Earth EVM testnet. The demo charges 0.01 RPTEST per report. [Payment and recovery](deploy/harbor/README.md#settle-and-recover).
- Added [cloud monitoring](deploy/harbor/README.md#cloud-observation) for Rillo, ME Guardian and eligible orders. Buyers can see when the service last checked their report.
- Added an [isolated Meta Earth payment test](scripts/me-payment/README.md) before switching the hosted checkout.

## 2026-12-20 · English site and institutional workbench

- Added the English demo and [institutional checkout](docs/risk-passport/institutional-checkout.md). An address lookup, quote, payment or invoice, signed report and repeat downloads share one order.
- The first [hosted demo](deploy/harbor/README.md) used Base Sepolia for settlement. Later orders use the Meta Earth testnet.

## Risk Passport 2.x · Address reports and monitoring

| Version | Change |
| --- | --- |
| [2.8](docs/risk-passport/observation.md) | Added [offline observation summaries](web/observation.html) and recovery drills for worker, database and RPC failures. |
| [2.7](docs/risk-passport/monitoring.md) | Added automatic rescoring, signed notifications, catch-up after disconnects and worker failover. |
| [2.6](docs/risk-passport/lifecycle.md) | Added report status, corrections, revocation and optional purchases for longer observation periods. |
| [2.5](docs/risk-passport/commerce.md) | Added institutional quotes, invoices, payment reconciliation and signed delivery. |
| [2.4](docs/risk-passport/protocol.md) | Separated the four-category address score from checks on vault decisions. Added paired HTML and PDF reports. |
| [2.2](docs/risk-passport/assessment.md) | Distinguished address activity from actions attributable to an agent. |
| [2.0](docs/risk-passport/PRD.md) | Introduced address-based reports, [previews and issuance](docs/risk-passport/delivery.md), with explicit coverage limits. |

## 客户报告 1.4 · 2026-12-11

归档指定地址的交互 HTML 与配套 PDF。工作台默认打开本期链上行为报告，保留历史案例入口。报告按四类行为呈现证据与覆盖范围，支持查询逐笔交易、查看付款和收款角色，以及在本机核对配套 PDF 的试阅签名。[使用说明](docs/customer-pilot.md) · [交互报告](web/client/指定地址风险护照.html) · [配套 PDF](web/client/指定地址风险护照.pdf)

## 0.2.0 · 2026-12-10 · 机构试点

上线本机客户工作台，提供 9 份主网报告、5 份合成规则案例、地址与 ME ID 的固定高度采集，以及 PDF、JSON 和签名回执。报告可离线验签，管理员可在本机登记更正或撤销。每份报告列明证据范围和缺件。[客户使用说明](docs/customer-pilot.md)

## 2026-12-10 · EVM 存证首版

新增 Solidity 报告登记合约、可复算的报告摘要、本地 EVM 端到端演示和 Meta Earth 公开测试网只读兼容性核验。 [运行说明](docs/evm-v1.md)

## 2026-12-09 · 委託轉帳報告的第一個可執行迭代

新增唯讀 CLI、歷史身份歸屬及單筆履約判定。雙入口共用證據及規則版本；包含固定測試網摘錄、合成任務和可重跑的 pstack 驗證流程。 [架构与用法](docs/passport-architecture.md)

## 2026-12-05 · 机构样板

新增[机构报告示例](docs/institution-passport.md)，展示添加已登记钱包后报告范围的变化。

## Repository setup

### Changed
- CODEOWNERS：@3956ray、@dalaoyuan2020、@Jennykowk-sudo 為全 repo 擁有者。兩位同事都可審核並合併所有 PR，方向與 ADR 由 mang sheng 批准（`docs/collaboration.md` §2.2）。
- CI 已啟用：`.github/workflows/kb-lint.yml`；`docs/ci/README.md` 改為說明文件。

### Added
- 協作與知識庫骨架：`AGENTS.md`、`docs/collaboration.md`、`docs/onboarding.md`、`knowledge/`（index、log、決策、調研、來源登記、錯題本）、`.agents/skills/`、`scripts/kb_lint.py`。
- ADR-0001〜0004：產品定位、對外差異說法、知識庫採 Markdown LLM Wiki、三工具分工。

---

Format adapted from [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
