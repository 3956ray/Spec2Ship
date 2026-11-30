---
id: ADR-0004
title: Grok Bot 調研、GPT 開發、Antigravity 驗收；交接只走 GitHub PR
status: proposed
date: 2026-11-30
deciders: [mang sheng]
drafted_by: Grok Bot
supersedes: null
superseded_by: null
sources: [S-0003, S-0004, S-0005, S-0006, S-0008, S-0009, S-0013]
confidential: false
---

# ADR-0004 Grok Bot 調研、GPT 開發、Antigravity 驗收；交接只走 GitHub PR

## 背景
mang sheng 手上有 Grok Bot、ChatGPT Desktop（Codex）、Antigravity、Gemini，另有兩位同事加入。各工具的記憶互不相通。

## 決定
- Grok Bot（可調用 Gemini）：搜尋、調研、需求驗證、知識庫維護。
- GPT / Codex：主要開發。Antigravity：零上下文驗收 GPT 的 PR（照 `.agents/skills/verify-spec2ship/`）。
- 共同規則放根目錄 `AGENTS.md`，技能放 `.agents/skills/`——兩個開發工具都原生讀取 [S-0003][S-0004][S-0005][S-0006]。
- pstack 的驗收技能與 feature map 從 `.cursor/skills/` 改放到 `.agents/skills/` [S-0008]。
- 交接只認 PR / issue 裡的交接單；AI 只開 PR，人合併。
- Antigravity 的驗收由人手動觸發。

## 證據
- 事實：Codex 與 Antigravity 官方文件都讀 `AGENTS.md` 與 `.agents/skills/` [S-0003]〜[S-0006]。
- 事實：Google 的 Elephant-Goldfish 模式主張深上下文起草、零上下文審查 [S-0009]。
- 不確定：有開發者稱 Google 消費者條款不允許其他 Agent 自動觸發 Antigravity [S-0013]，未查到原文，所以先保守用手動觸發。

## 後果
- 好處：所有工具和人看同一份規則與技能；交接可追溯。
- 代價：多一步人工轉交 PR 給 Antigravity。
- 重新討論：確認 Google 條款後，或 Antigravity 推出官方的 PR 審查整合。
