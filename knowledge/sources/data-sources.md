# 產品資料源登記

產品（Risk Passport 評分）會讀取的資料。開發前由 Grok Bot 查證、GPT 在程式碼裡實際接通後把「狀態」改成 `已接通`。

| ID | 名稱 | 用途 | 存取方式 | 費用 / 限額 | 狀態 | 備註 |
|---|---|---|---|---|---|---|
| D-001 | ME ID | 地址登记与子账户查验 | JS SDK、Hub 查询 | 待核 | 部分 | 不推定全量地址或法人归属 |
| D-002 | ME Network RPC | 区分 EVM 与 Hub | JSON-RPC | 待核 | 历史演示 | 新凭证仅本机 Anvil 实验 |
| D-003 | Etherscan API | EVM 錢包歷史 | REST | 免費檔有限額 | 未驗證 | |
| D-004 | Aave / Compound 合約事件 | 借還款、清算紀錄 | RPC 讀事件 | 免費 | 未驗證 | |
| D-005 | 制裁名單篩查（Chainalysis 或 TRM 免費介面） | 風險信號 | REST | 免費 | 未驗證 | 只做制裁比對，不是完整 AML |
| D-006 | Hyperliquid 公開 API | 交易、盈虧、回撤 | REST | 免費 | 未驗證 | |
| D-007 | GoldRush / Dune | 批量歷史資料 | API | 付費（可選） | 未採用 | |
| D-008 | ME Hub REST | 事件索引、区块、交易和回执 | Cosmos REST | 配额待核 | 单节点已回放 | 归档保留和独立性待核 |
| D-009 | ME Explorer | 交易定位与基础标签 | 浏览器 | 待核 | 链接 | 缺口与标签需回原始证据核验 |
| D-010 | RiskPassportRegistry 与 LendingProtocolDemo | 登记状态、版本、摘要及示例借贷判断 | ME 测试网 EVM RPC 与 Hub 回执 | 配额待核 | 已实测 | [合约与回执](../../web/registry-evidence.json)，合成评分专用 |
