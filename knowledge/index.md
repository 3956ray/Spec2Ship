# 知識庫目錄

查任何問題先讀這頁，再打開對應頁面。每頁一行：連結 — 一句話摘要（狀態，更新日）。規則見 [SCHEMA.md](SCHEMA.md)。時間線見 [log.md](log.md)。

## 基礎
- [SCHEMA.md](SCHEMA.md) — 知識庫怎麼維護：ingest / query / lint、頁面格式、信心標記
- [glossary.md](glossary.md) — 統一用詞：Risk Passport、ME ID、建議額度…
- [log.md](log.md) — 只追加的時間線

## 決策（ADR）
- [decisions/README.md](decisions/README.md) — ADR 規則與清單
- [decisions/_template.md](decisions/_template.md) — ADR 模板
- [decisions/ADR-0001-positioning-risk-input-not-lender.md](decisions/ADR-0001-positioning-risk-input-not-lender.md) — 只賣風控輸入，不放貸（proposed，2026-11-30）
- [decisions/ADR-0002-differentiation-wording.md](decisions/ADR-0002-differentiation-wording.md) — 評地址背後的人，不說「第一個」（proposed，2026-11-30）
- [decisions/ADR-0003-knowledge-base-markdown-wiki.md](decisions/ADR-0003-knowledge-base-markdown-wiki.md) — Markdown LLM Wiki，向量檢索延後（proposed，2026-11-30）
- [decisions/ADR-0004-tool-roles-and-handoff.md](decisions/ADR-0004-tool-roles-and-handoff.md) — Grok Bot 調研、GPT 開發、Antigravity 驗收（proposed，2026-11-30）

## 調研
- [主体、仓位和签发的证据边界](research/subject-and-position-evidence.md) — ME ID、仓位覆盖、集中度与可更新凭证的产品规则。
- [research/README.md](research/README.md) — 調研頁規則
- [research/_template.md](research/_template.md) — 調研頁模板
- [research/collaboration-patterns.md](research/collaboration-patterns.md) — 多 AI + 多人協作與知識沉澱的現成做法（draft，2026-11-30）
- [借貸協議風險方法](research/lending-risk-methods.md) — 抵押部位公式、機構承銷、實際平均及付款履約分母（reviewed，2026-12-10）

## 來源
- [sources/README.md](sources/README.md) — 怎麼登記來源、可信度分級
- [sources/registry.md](sources/registry.md) — 調研來源登記
- [sources/data-sources.md](sources/data-sources.md) — 產品資料源登記（D-001〜D-007）

## 錯題本
- [lessons/LESSONS.md](lessons/LESSONS.md) — 踩坑紀錄與晉升門檻（LE-001〜LE-003）
