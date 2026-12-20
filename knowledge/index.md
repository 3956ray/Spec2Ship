# 知識庫目錄

查任何問題先讀這頁，再打開對應頁面。每頁一行：連結 — 一句話摘要（狀態，更新日）。規則見 [SCHEMA.md](SCHEMA.md)。時間線見 [log.md](log.md)。

## 产品复查
- [机构 Agent 如何购买报告](research/agent-pay.md) — 采购授权、按次付款、转账认领及自愿凭证的适用范围（draft，2026-12-18）
- [地址与 Agent 行为评估](research/agent-address.md) — 借贷评估方法、Rillo 与 Guardian 交易复核、付款占比和策略预期、ERC-8004 适用范围（draft，2026-12-18）
- [地址报告接收与可选状态证明](research/passport-v2.md) — 主网样本、接收边界及生态证据（draft，2026-12-14）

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
- [地址收付复核案例](research/address-evidence-review.md) — 同一对手的多笔收付如何查证，哪些判断需要订单。
- [悬赏发放归属与批量付款覆盖](research/bounty-payment-evidence.md) — 两种付款结构的主网对照与归属限制。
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
