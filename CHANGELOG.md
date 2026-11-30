# Changelog

格式參考 [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/)。只記**對產品或協作方式有影響**的變化；知識庫的日常進出記在 [knowledge/log.md](knowledge/log.md)。

## [Unreleased]

### Changed
- CODEOWNERS：@3956ray、@dalaoyuan2020、@Jennykowk-sudo 為全 repo 擁有者。兩位同事都可審核並合併所有 PR，方向與 ADR 由 mang sheng 批准（`docs/collaboration.md` §2.2）。
- CI 已啟用：`.github/workflows/kb-lint.yml`；`docs/ci/README.md` 改為說明文件。

### Added
- 協作與知識庫骨架：`AGENTS.md`、`docs/collaboration.md`、`docs/onboarding.md`、`knowledge/`（index、log、決策、調研、來源登記、錯題本）、`.agents/skills/`、`scripts/kb_lint.py`。
- ADR-0001〜0004：產品定位、對外差異說法、知識庫採 Markdown LLM Wiki、三工具分工。
