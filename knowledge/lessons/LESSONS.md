# 錯題本（LESSONS）

所有人和所有 AI 共用一本。做法參考 [S-0010]、[S-0011] 與 pstack `/correct`。

## 什麼時候記
- 出錯（開發錯誤、查證錯誤、引用錯誤）、被人糾正、驗收被退回、同一件事要第二次解釋。
- **調研和開發都記在這裡**，用 `area` 區分。

## 怎麼記
1. 先 `rg "key: <你想的 key>" knowledge/lessons/LESSONS.md` 或搜關鍵字，找同類條目。
2. 有 → `seen` +1，`seen_on` 加日期，`evidence` 加一筆。**同一任務內重試只算一次。**
3. 沒有 → 在「條目」最後新增，編號取下一個。
4. 只寫一句可檢查的規則、根因、證據和驗證方法。**不貼原始報錯堆疊、不寫金鑰、不寫客戶資訊。**

## 門檻（`scripts/kb_lint.py` 會檢查）
| seen | 狀態 | 要做什麼 |
|---|---|---|
| 1 | `candidate` | 只記錄 |
| 2 | `promotion_pending` | 下次週同步必須討論晉升到哪 |
| ≥3 | 必須是 `promoted` 或 `rejected` | 否則 CI 失敗 |

晉升目標依序（能往上就不往下）：架構 → 檢查/lint/CI → 測試 → 技能（`.agents/skills/`）→ AGENTS.md 一行規則。晉升時填 `promoted_to`。涉及資金、安全、合約、對外發言的晉升一律要人批准。

## 條目模板
```markdown
### LE-NNN <一句話規則（可檢查）>
- key: <short-slug>
- area: research | dev | collab
- status: candidate
- seen: 1
- seen_on: [YYYY-MM-DD]
- rule: <要做什麼 / 不要做什麼>
- cause: <根因>
- evidence:
  - YYYY-MM-DD <任務或 PR>：<發生了什麼>
- check: <怎麼確認遵守了：指令、lint 規則或清單>
- promoted_to: null
```

## 條目

### LE-001 數字類論斷要引用一手來源並寫存取日，引用前重新打開
- key: stale-or-secondary-number
- area: research
- status: promoted
- seen: 4
- seen_on: [2026-11-30]
- rule: 引用任何數字前，打開一手來源確認當前值，登記存取日；二手文章的數字只當線索。
- cause: 沿用舊文章或二手轉述的數字，沒有回到一手來源，或把累計量當存量。
- evidence:
  - 2026-11-30 市場驗證：Maple syrupUSDT 抵押率引 2025-10 文章的 140%，官網透明度頁當日為 127.2%（由產品發現）。
  - 2026-11-30 方向報告：舊版「無抵押只佔 0.28%」錯誤，已更正。
  - 2026-11-30 方向報告：舊版「x402 一個月 145 萬美元」錯誤，已更正。
  - 2026-11-30 市場調研：Credit Coop「25 億美元」是 2023 年以來累計量，當前在貸約 900 萬。
- check: `kb_lint.py` 檢查引用的 `S-xxxx` 都已登記；registry 的「存取日」欄必填；技能 `research-claim-check`。
- promoted_to: [.agents/skills/research-claim-check/, sources/registry.md 的存取日欄位]

### LE-002 專有名詞先查用詞表，不憑記憶或語音辨識
- key: naming-confusion
- area: collab
- status: promoted
- seen: 3
- seen_on: [2026-11-30]
- rule: 產品名、協議名、鏈名先對 `knowledge/glossary.md`；不在表內的先查證再加入。
- cause: 語音輸入和相似名稱造成混淆。
- evidence:
  - 2026-11-30：「Visa Passport」應為 Risk Passport。
  - 2026-11-30：「Create Protocol」應為 Cred Protocol。
  - 2026-11-30：搜到的 `.me` Agent 協議在 Solana 上，與 ME Network 無關。
- check: glossary.md 存在並被 onboarding 第一步引用。
- promoted_to: [knowledge/glossary.md]

### LE-003 Gemini 未聯網時的意見不能當事實
- key: gemini-unverified
- area: research
- status: candidate
- seen: 1
- seen_on: [2026-11-30]
- rule: Gemini 搜尋額度用完或未聯網時，它的意見一律標「不確定 — Gemini 意見，未即時查證」。
- cause: 交叉檢查時 Gemini 搜尋額度用盡，只能用模型內知識。
- evidence:
  - 2026-11-30 方向報告：Gemini 指出「鏈上歷史預測還款能力可能偏弱」，無即時來源。
- check: 人工（SCHEMA.md 信心標記一節）。
- promoted_to: null
