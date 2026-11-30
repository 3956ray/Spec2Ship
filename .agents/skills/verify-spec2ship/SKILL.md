---
name: verify-spec2ship
description: Use to verify any Spec2Ship pull request or feature by driving the real Risk Passport demo (query passport, get limit, limit grows with good repayment, new agent does not add limit, default freezes limit) and capturing evidence. Read before reviewing a PR or declaring a feature done.
---

# 驗收 Spec2Ship

> **狀態：骨架（2026-11-30）。** 還沒有可執行的程式碼，所以 Launch / Doctor / Drive 尚未填寫、也未實際跑過。第一個 Demo 可跑後，由 GPT 依 pstack `create-verification-skill` 的步驟補齊並**實際跑通一次**，PR 交 mang sheng 審。在那之前，這個技能只能用來讀 feature map 的預期行為。

## 誰用、怎麼用
- **Antigravity**：驗收 GPT 的 PR。只讀 PR、`AGENTS.md` 和本技能，不讀作者的聊天紀錄（零上下文審查）。
- **GPT / Codex**：寫功能前先在 `features/` 寫或更新功能頁；交 PR 前自測一次。
- 本檔的修改需要 mang sheng 審查（CODEOWNERS），避免寫碼者放寬驗收標準。

## Launch
<待第一個 Demo 後填寫：本機鏈或 ME 測試網、部署指令、就緒訊號、拆除指令>

## Doctor
<待填寫：唯讀健康檢查——RPC 可連、合約地址正確、版本正確>

## Drive
<待填寫：照 features/ 每頁的步驟驅動；優先用穩定的介面（合約函式、API 路由、CLI 指令）>

## Evidence
- 每次驗收記：功能 ID、入口、指令、輸出、exit code、交易 hash（如有）、鏈上狀態的第二次唯讀查詢結果。
- 證據存 `verify-spec2ship/evidence/<日期>-<PR號>/`（本機，已 gitignore），摘要貼在 PR 留言。
- 不能用測試專用的捷徑代替真實使用者路徑；沒跑到的入口要寫「未驗證」和原因，不能用別的入口代替。

## Cleanup
<待填寫：只關掉本次啟動的程序；證據保留>

## 功能地圖
見 [features/README.md](features/README.md)。
