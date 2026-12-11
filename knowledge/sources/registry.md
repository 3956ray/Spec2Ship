# 調研來源登記

規則見 [README.md](README.md)。ID 永不重用。

| ID | 標題 | URL | 類型 | 可信度 | 發布日 | 存取日 | 用於 | 備註 |
|---|---|---|---|---|---|---|---|---|
| S-0001 | Karpathy — LLM Wiki（idea file） | https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f | 一手 | A | 2026-04 | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0003-knowledge-base-markdown-wiki.md | index.md 在 ~100 來源、數百頁規模夠用；建議規模大時用 qmd |
| S-0002 | tobi/qmd — 本機 Markdown 混合檢索 | https://github.com/tobi/qmd | 一手 | A | — | 2026-11-30 | decisions/ADR-0003-knowledge-base-markdown-wiki.md | BM25 + 向量 + LLM 重排，CLI + MCP |
| S-0003 | OpenAI Codex — Custom instructions with AGENTS.md | https://developers.openai.com/codex/guides/agents-md | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | 從 repo 根目錄往下串接 AGENTS.md，預設上限 32 KiB |
| S-0004 | OpenAI Codex — Skills | https://developers.openai.com/codex/skills | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | repo 技能位置 `.agents/skills` |
| S-0005 | Google Antigravity — Skills | https://antigravity.google/docs/skills | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | 預設 `.agents/skills`，相容舊的 `.agent/skills` |
| S-0006 | Google Antigravity — Rules | https://antigravity.google/docs/rules | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | 讀 `AGENTS.md` / `GEMINI.md` / `.agents/rules/*.md` |
| S-0007 | agents.md — AGENTS.md 開放格式 | https://agents.md | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md | |
| S-0008 | pstack（Lauren Tan，cursor/plugins） | https://github.com/cursor/plugins/tree/main/pstack | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | MIT；create/maintain-verification-skill、correct、reflect |
| S-0009 | Google — Elephant-Goldfish Model | https://github.com/google/elephant-goldfish-model | 一手 | A | 2026-11-07 | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | 深上下文寫規格，零上下文子代理壓力測試 |
| S-0010 | ZShipZuck —「地圖 + 錯題本」 | https://x.com/ZShipZuck/status/2125142243942219990 | 社群 | C | 2026-11-24 | 2026-11-30 | research/collaboration-patterns.md, lessons/LESSONS.md | 3 個不同日期才晉升；永久規範上限 60 條；高風險需人批准 |
| S-0011 | 宝玉 — 目標 → 驗收 → 改進；lessons.md | https://x.com/dotey/status/2123667995570413718 | 社群 | B | 2026-11-20 | 2026-11-30 | research/collaboration-patterns.md | 最佳實踐做成 Skill；定期重構後重跑測試 |
| S-0012 | Chase Lu — 跨 Agent 共享記憶（Hot/Warm/Cold） | https://x.com/ChaseLuBuildLab/status/2126730356422488150 | 社群 | C | 2026-11-28 | 2026-11-30 | research/collaboration-patterns.md | 一個 AGENTS.md 給 Codex/Antigravity/Cursor 共用 |
| S-0013 | Ivo Kohler — Google 條款與自動觸發 Antigravity | https://x.com/IvoKohler9/status/2122386718116794787 | 社群 | D | 2026-11-16 | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | 未查到 Google 原文，僅作風險線索 |
| S-0014 | Michael Nygard — Documenting Architecture Decisions | https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions | 一手 | A | 2011-11-15 | 2026-11-30 | decisions/README.md | ADR 原始格式 |
| S-0015 | adr.github.io — ADR 社群資源 | https://adr.github.io | 二手 | B | — | 2026-11-30 | decisions/README.md | |
| S-0016 | Keep a Changelog 1.1.0 | https://keepachangelog.com/en/1.1.0/ | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md | |
| S-0017 | kfchou/wiki-skills | https://github.com/kfchou/wiki-skills | 一手 | B | — | 2026-11-30 | research/collaboration-patterns.md | ingest/query/lint 技能 + pre-commit 擋壞連結與缺 frontmatter |
| S-0018 | GitHub Docs — About code owners | https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md | |
| S-0019 | Clearpool — Credit risk scoring（Credora 分潤 15%） | https://docs.clearpool.finance/clearpool/how-it-works/credit-vaults/credit-risk-scoring | 一手 | A | — | 2026-12-10 | decisions/ADR-0001-positioning-risk-input-not-lender.md, research/lending-risk-methods.md | 外部借款人評級與借款能力評估 |
| S-0020 | Maple — syrupUSDT 透明度頁 | https://maple.finance/transparency/products/syrupusdt | 一手 | A | — | 2026-11-30 | decisions/ADR-0001-positioning-risk-input-not-lender.md | 2026-11-30：池抵押率 127.2%；數字會變，引用時寫存取日 |
| S-0021 | ME Network 開發者部落格 | https://www.mec.me/en-US/developer-blog | 一手 | B | 2026-09-02 | 2026-11-30 | decisions/ADR-0002-differentiation-wording.md | 測試網 V2.0.17：驗證 ME ID 地址及衍生子帳戶地址私鑰；未找到介面文件 |
| S-0022 | Aave — Health Factor & Liquidations | https://aave.com/help/borrowing/liquidations | 一手 | A | — | 2026-12-10 | research/lending-risk-methods.md | 抵押品清算門檻的價值加權與部位健康因子 |
| S-0023 | Morpho Blue — Morpho.sol | https://github.com/morpho-org/morpho-blue/blob/main/src/Morpho.sol | 一手 | A | — | 2026-12-10 | research/lending-risk-methods.md | _isHealthy 對債務與市場 LLTV 上限的比較 |
| S-0024 | Galaxy Research — The State of Crypto Leverage, Q2 2026 | https://www.galaxy.com/insights/research/crypto-leverage-report-q2-2026-defi-lending-decline-futures-open-interest | 一手 | B | 2026-08-17 | 2026-12-10 | research/lending-risk-methods.md | 作者統計 8 月 7 日 Aave V3 Core 存量部位 |
| S-0025 | Credora — Trading Firms Model | https://www.credora.network/docs/methodologies/issuer-and-structured-products/trading_firms/ | 一手 | A | — | 2026-12-10 | research/lending-risk-methods.md | 機構財務、業務兩軸及個別授信調整 |
| S-0026 | Credora — DeFi risk rating methodology | https://www.credora.network/methodology/ | 一手 | A | — | 2026-12-10 | research/lending-risk-methods.md | 等級尺度、年度 PD 或 PSL 的適用對象 |
| S-0027 | Maple — Borrower Introduction | https://docs.maple.finance/maple-for-borrowers/introduction | 一手 | A | — | 2026-12-10 | research/lending-risk-methods.md | 機構身分、信用審查與貸款條款 |
| S-0028 | Maple — Navigating Volatility | https://maple.finance/insights/navigating-volatility-maples-performance-during-cryptos-largest-liquidation-event | 一手 | B | 2025-02-07 | 2026-12-10 | research/lending-risk-methods.md | 2025-02-06 歷史跨池平均抵押率，加權口徑未列 |
| S-0029 | Galaxy Research — The State of Crypto Leverage, Q3 2026 | https://www.galaxy.com/insights/research/crypto-leverage-report-q3-2026-defi-cefi-aave-dat-debt-futures-open-interest | 一手 | B | 2026-12-10 | 2026-12-10 | research/lending-risk-methods.md | 11 月 16 日 Aave V3 Core 快照，借款模式、債務加權 LTV 及 HF 各有分母 |
| S-0030 | Meta Earth — ME ID | https://www.mec.me/en-US/me-id | 一手 | A | — | 2026-12-10 | research/subject-and-position-evidence.md | 個人身份及 KYC |
| S-0031 | Meta Earth — JS SDK | https://docs.mec.me/docs/development-guides/developer-guide/js-sdk/ | 一手 | A | — | 2026-12-10 | research/subject-and-position-evidence.md | 正反向綁定、bank、質押與合約查詢 |
| S-0032 | Aave V3 — Pool | https://aave.com/docs/aave-v3/smart-contracts/pool | 一手 | A | — | 2026-12-10 | research/subject-and-position-evidence.md | 具名協議的抵押與負債狀態 |
| S-0033 | Ethereum — JSON-RPC | https://ethereum.org/developers/docs/apis/json-rpc/ | 一手 | A | — | 2026-12-10 | research/subject-and-position-evidence.md | 指定區塊的狀態讀取與 logs |
| S-0034 | EIP-712 — Typed structured data | https://eips.ethereum.org/EIPS/eip-712 | 一手 | A | — | 2026-12-10 | research/subject-and-position-evidence.md | 結構化簽發與域分隔 |
| S-0035 | ERC-1271 — Contract signatures | https://eips.ethereum.org/EIPS/eip-1271 | 一手 | A | — | 2026-12-10 | research/subject-and-position-evidence.md | 合約型簽發者的簽名驗證 |
| S-0036 | ERC-5192 — Minimal Soulbound NFTs | https://eips.ethereum.org/EIPS/eip-5192 | 一手 | A | — | 2026-12-10 | research/subject-and-position-evidence.md | 錢包可發現的鎖定介面 |
| S-0037 | ERC-8498 — Namespaced State Transitions for SBTs | https://eips.ethereum.org/EIPS/eip-8498 | 一手 | A | — | 2026-12-10 | research/subject-and-position-evidence.md | 具版本與策略的狀態轉移，草案 |
