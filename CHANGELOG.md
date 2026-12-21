# Changelog

## 2026-12-20 · HARBOR monitoring and ME test payments

[Cloud checks](deploy/harbor/README.md#cloud-observation) follow the public Rillo and ME Guardian examples and eligible purchases. Authenticated buyer status includes the last completed check. [Meta Earth x402](scripts/me-payment/README.md) adds a separate test-only RPTEST checkout with order recovery. The hosted checkout still uses Base Sepolia. The automated suite runs without public payments.

## 2026-12-20 · HARBOR hosted demo

The English site and gated workbench now run in an isolated testnet environment. The [recorded purchase](submission/README.md) connects a Rillo lookup on ME Hub with a single x402 payment on Base Sepolia, signed issuance, repeat pickup and file verification. [Deployment notes](deploy/harbor/README.md) cover sign-in, limits and recovery.

## 2026-12-20 · English institutional checkout

P32 adds the English site and role-specific workbench. P33 binds a private testnet lookup to an immutable quote, reconciled payment or invoice, signed issuance and repeatable delivery. [Demo and limits](docs/risk-passport/institutional-checkout.md). This release also includes the preceding address, protocol, commerce, status, monitoring and bilingual reporting milestones.

## 客户报告 1.4 · 2026-12-11

归档指定地址的交互 HTML 与配套 PDF。工作台默认打开本期链上行为报告，保留历史案例入口。报告按四类行为呈现证据与覆盖范围，支持查询逐笔交易、查看付款和收款角色，以及在本机核对配套 PDF 的试阅签名。[交付入口与还原说明](README.md)

## 0.2.0 · 2026-12-10 · 机构试点

上线本机客户工作台，提供 9 份主网报告、5 份合成规则案例、地址与 ME ID 的固定高度采集，以及 PDF、JSON 和签名回执。报告可离线验签，管理员可在本机登记更正或撤销。每份报告列明证据范围和缺件。[客户使用说明](docs/customer-pilot.md)

## 2026-12-09 · 委託轉帳報告的第一個可執行迭代

新增唯讀 CLI、歷史身份歸屬及單筆履約判定。雙入口共用證據及規則版本；包含固定測試網摘錄、合成任務和可重跑的 pstack 驗證流程。


格式參考 [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/)。只記**對產品或協作方式有影響**的變化；知識庫的日常進出記在 [knowledge/log.md](knowledge/log.md)。

## [Unreleased]

### Changed
- CODEOWNERS：@3956ray、@dalaoyuan2020、@Jennykowk-sudo 為全 repo 擁有者。兩位同事都可審核並合併所有 PR，方向與 ADR 由 mang sheng 批准（`docs/collaboration.md` §2.2）。
- CI 已啟用：`.github/workflows/kb-lint.yml`；`docs/ci/README.md` 改為說明文件。

### Added
- 協作與知識庫骨架：`AGENTS.md`、`docs/collaboration.md`、`docs/onboarding.md`、`knowledge/`（index、log、決策、調研、來源登記、錯題本）、`.agents/skills/`、`scripts/kb_lint.py`。
- ADR-0001〜0004：產品定位、對外差異說法、知識庫採 Markdown LLM Wiki、三工具分工。

## 2026-12-10 · EVM 存证首版

新增 Solidity 报告登记合约、可复算的报告摘要、本地 EVM 端到端演示和 Meta Earth 公开测试网只读兼容性核验。
