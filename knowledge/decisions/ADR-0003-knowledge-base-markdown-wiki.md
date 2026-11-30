---
id: ADR-0003
title: 知識庫用 Markdown LLM Wiki，向量檢索等觸發條件再加
status: proposed
date: 2026-11-30
deciders: [mang sheng]
drafted_by: Grok Bot
supersedes: null
superseded_by: null
sources: [S-0001, S-0002]
confidential: false
---

# ADR-0003 知識庫用 Markdown LLM Wiki，向量檢索等觸發條件再加

## 背景
調研資料散在多個聊天、多個工具和多份報告裡，數字被更正後舊版本還在流傳（例如 Maple 抵押率、「無抵押佔 0.28%」）。三個人 + 三個 AI 工具需要讀寫同一份知識。

## 決定
- 用 Karpathy 式 LLM Wiki：`knowledge/` 下的 Markdown 頁面 + `index.md`（目錄）+ `log.md`（時間線）+ 來源登記 + ADR，由 AI 維護、人審 PR。
- 搜尋先用 `rg`。觸發條件出現時（`knowledge/` > ~150 頁，或 `index.md` > ~25 KB，或錯題本出現 2 次「Agent 沒找到已有答案」），加本機混合檢索 qmd [S-0002]，不另建向量資料庫服務。

## 證據
- 事實：Karpathy 指出 index.md 在約 100 份來源、數百頁的規模下就很好用，不需要 embedding RAG；規模大了再上 qmd 這類搜尋 [S-0001]。
- 事實：我們目前調研文件約十幾份（2026-11-30 盤點 box 上的 `spec2ship/`、`harbor-sales/`）。
- 推斷：我們的問題是「零散、重複、證據難追」，要靠結構（來源 ID、信心標記、ADR）解，向量檢索解決的是「找不到」。

## 考慮過的其他選項
- 向量資料庫（如託管向量庫 + RAG）：每個工具都要接同一服務；內容無法 diff 和審查；目前規模用不到。
- Notion / Google Docs：AI 工具讀寫不便，沒有 PR 審查。

## 後果
- 好處：零基礎設施；任何工具、Obsidian、GitHub 網頁都能讀；變更可審、可回滾。
- 代價：需要紀律（index 與 log 要更新）——由 `scripts/kb_lint.py` 強制。
- 重新討論：觸發條件任一成立。
