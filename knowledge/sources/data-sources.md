# 產品資料源登記

產品（Risk Passport 評分）會讀取的資料。開發前由 Grok Bot 查證、GPT 在程式碼裡實際接通後把「狀態」改成 `已接通`。

| ID | 名稱 | 用途 | 存取方式 | 費用 / 限額 | 狀態 | 備註 |
|---|---|---|---|---|---|---|
| D-001 | ME ID | 把錢包、子地址、Agent 歸到同一真人 | ME Network 合約 / SDK（待確認） | — | 未驗證 | 子帳戶衍生與驗證方法要問 ME 團隊（見 ADR-0002） |
| D-002 | ME Network RPC | 讀 ME 鏈上交易與合約狀態；部署 Passport 與示範借貸合約 | JSON-RPC | — | 已連通（產品報告，2026-11-30） | 沒有區塊瀏覽器和索引器 |
| D-003 | Etherscan API | EVM 錢包歷史 | REST | 免費檔有限額 | 未驗證 | |
| D-004 | Aave / Compound 合約事件 | 借還款、清算紀錄 | RPC 讀事件 | 免費 | 未驗證 | |
| D-005 | 制裁名單篩查（Chainalysis 或 TRM 免費介面） | 風險信號 | REST | 免費 | 未驗證 | 只做制裁比對，不是完整 AML |
| D-006 | Hyperliquid 公開 API | 交易、盈虧、回撤 | REST | 免費 | 未驗證 | |
| D-007 | GoldRush / Dune | 批量歷史資料 | API | 付費（可選） | 未採用 | |
