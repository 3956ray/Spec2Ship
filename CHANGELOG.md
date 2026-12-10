# Changelog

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
