---
title: 多 AI 工具 + 多人協作與知識沉澱的現成做法
status: draft
owner: mang sheng
updated: 2026-11-30
sources: [S-0001, S-0003, S-0004, S-0005, S-0006, S-0007, S-0008, S-0009, S-0010, S-0011, S-0012, S-0013, S-0016, S-0017, S-0018]
confidential: false
---

# 多 AI 工具 + 多人協作與知識沉澱的現成做法

## 一句話結論
主流做法收斂到同一套：**一份薄的 AGENTS.md 當共同入口 + 純 Markdown 知識庫 + 錯題本按重複次數晉升成技能或檢查 + 寫與審分開**。我們照這套做，細節見 `docs/collaboration.md`。信心：高（工具位置有官方文件；流程做法來自多個獨立實踐者）。

## 事實
- Codex 從 repo 根往下串接 `AGENTS.md`，預設上限 32 KiB [S-0003]；技能放 `.agents/skills` [S-0004]。
- Antigravity 讀 `AGENTS.md` / `GEMINI.md` / `.agents/rules/*.md` [S-0006]，技能預設 `.agents/skills` [S-0005]。AGENTS.md 是跨工具的開放格式 [S-0007]。
- Karpathy LLM Wiki：raw 來源不可改、wiki 由 LLM 維護、schema 檔規範；ingest / query / lint 三個操作；index.md + log.md [S-0001]。已有多個開源實作，例如 wiki-skills 用 pre-commit 擋壞連結和缺 frontmatter [S-0017]。
- pstack：create-verification-skill 生成驗收技能與 feature map；maintain-verification-skill 維護；`/correct` 依「架構 → 型別/檢查 → 測試 → 文件」順序修重複錯誤 [S-0008]。
- Google Elephant-Goldfish：深上下文起草規格，零上下文子代理壓力測試 [S-0009]。
- 錯題本實踐：新坑先記 candidate，3 個不同日期／任務才晉升；永久規範有上限；高風險規則要人批准；不貼原始報錯與機密 [S-0010]。宝玉：每輪往 lessons.md 記教訓、把最佳實踐做成 Skill、定期重構後重跑測試 [S-0011]。
- 跨工具共享記憶：一個 AGENTS.md 給多個工具，記憶分 Hot / Warm / Cold，私有 GitHub repo 同步並在 push 前掃金鑰 [S-0012]。
- 團隊對齊的標準件：ADR、Keep a Changelog [S-0016]、CODEOWNERS [S-0018]。

## 推斷
- 我們的門檻定「第 2 次 → 待晉升、第 3 次 → 必須處理」，比 [S-0010] 的「3 次才晉升」早一步提醒，符合 mang sheng 的「兩到三次」要求。
- 因為 repo 公開，S-0012 的「私有 repo 放記憶」對應到我們的 `Spec2Ship-private`。

## 不確定（以及怎麼驗證）
- 「其他 Agent 自動觸發 Antigravity 違反 Google 消費者條款」只見於一則 X 貼文 [S-0013] → 驗證方法：查 Google Antigravity 服務條款原文；確認前用手動觸發。
- 「Lauren Tan：同一個錯不修第二次，做成技能」的引述來自二手轉述貼文，未找到原影片時間點 → pstack `/correct` 文件本身已表達同一原則 [S-0008]，以文件為準。

## 相關
- ADR-0003、ADR-0004
