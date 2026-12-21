# 交接單模板

供 PR 或 issue 留下可公開的交接摘要。本機跨工具迭代的 JSON 回覆格式和保存方式見[開發工作流](development-workflow.md)。

```markdown
## 交接：<從誰> → <給誰>   日期：YYYY-MM-DD（Asia/Shanghai）

**目標**：<一句話：這次要達成什麼>
**相關**：ADR-xxxx / feature 頁 `features/<slug>.md` / 研究頁 / issue #

**已完成**
- …

**證據**（指令 + 結果，或截圖路徑，或來源 ID）
- `<command>` → exit 0 / 觀察到 …

**沒做 / 做不到（以及原因）**
- …

**接手的人要做**
1. …

**驗收標準**（接手的人照這個判斷通過或退回）
- …

**新記到錯題本的**：LE-xxx（沒有就寫「無」）
```
