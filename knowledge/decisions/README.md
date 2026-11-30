# 決策紀錄（ADR）

格式改自 Michael Nygard 的 ADR [S-0014]，參考 [S-0015]。一個決策一個檔：`ADR-NNNN-<slug>.md`。

## 規則
- **狀態**：`proposed`（起草中）→ `accepted`（mang sheng 批准）/ `rejected`；被新決策取代時改成 `superseded`，並填 `superseded_by`。
- **不改舊結論**：方向變了就寫新 ADR，在 `supersedes` 指向舊的。舊 ADR 只能改狀態欄位。
- **證據必填**：每份 ADR 的 `sources` 至少一個來源 ID；沒有來源的決策要在「證據」節寫明「判斷，無外部證據」。
- **誰能寫**：任何人或 AI 都能起草 `proposed`；只有 mang sheng 能改成 `accepted`。
- 複製 [_template.md](_template.md) 開始。

## 目前的決策
- [ADR-0001 定位：只賣風控輸入，不放貸](ADR-0001-positioning-risk-input-not-lender.md) — proposed
- [ADR-0002 對外差異說法：評地址背後的人](ADR-0002-differentiation-wording.md) — proposed
- [ADR-0003 知識庫：Markdown LLM Wiki，向量檢索延後](ADR-0003-knowledge-base-markdown-wiki.md) — proposed
- [ADR-0004 工具分工與交接](ADR-0004-tool-roles-and-handoff.md) — proposed
