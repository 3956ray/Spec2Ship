# 知識庫規則（給維護它的 AI 和人）

這是 Karpathy LLM Wiki 模式 [S-0001] 的 Spec2Ship 版本。三種操作：

## Ingest（加入新資料）
1. 原始材料（PDF、網頁、截圖）放本機 `MetaEarth/inbox/`，不進 repo。
2. 在 `sources/registry.md` 登記，拿到 `S-xxxx`。
3. 更新或新增 `research/<topic>.md`：把新資料整合進既有頁，**標出與舊結論矛盾的地方**（寫在「矛盾與更正」節），不要另開一頁重複內容。
4. `index.md` 加或改一行；`log.md` 追加 `## [YYYY-MM-DD] ingest | <標題>`。

## Query（回答問題）
1. 先讀 `index.md`，再打開相關頁；需要時 `rg` 全文搜尋。
2. 回答要引用來源 ID。
3. 值得保留的答案（比較表、分析）存回 `research/`，並更新 index 與 log（`query | …`）。

## Lint（健康檢查）
- 機械部分：`python3 scripts/kb_lint.py`（壞連結、未進 index 的頁、未登記的來源 ID、缺 frontmatter、錯題本超門檻、機密標記、疑似金鑰）。
- 判斷部分（每兩週一次，乾淨上下文）：頁面間矛盾、被新資料推翻的舊說法、存取日超過 30 天的數字、缺頁的重要概念。結果記 `log.md`（`lint | …`）。

## 頁面格式
`research/` 與 `decisions/` 的頁面必須有 frontmatter：

```yaml
---
title: …
status: draft | reviewed | stale        # ADR 用 proposed/accepted/rejected/superseded
owner: <人>
updated: YYYY-MM-DD
sources: [S-0001, S-0002]
confidential: false                      # true 的檔案不准進公開 repo
---
```

## 信心標記
每條結論前標一個：
- **事實**：有 A/B 級來源直接支持。
- **推斷**：由事實推出，寫明推理。
- **不確定**：只有 C/D 級來源、來源互相矛盾，或沒查到——要寫怎麼驗證。

Gemini 未聯網時給的意見一律算「不確定」，標「Gemini 意見，未即時查證」。

## 時間
所有日期用 Asia/Shanghai，格式 `YYYY-MM-DD`。
