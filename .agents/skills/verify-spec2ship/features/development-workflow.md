# P6 · 本機 LangChain 開發工作流

## Sub-features

為一次任務固定上下文，生成 Grok Bot 研究、Codex 實作和 Antigravity 驗收交接單。可跨程序接續，保留退回後的新交接及歷史回覆。

## How to get to it (user POV)

在 repo 根目錄使用 Node 24 和 `npm ci`。依[操作指南](../../../../docs/development-workflow.md)用新的執行編號與本機摘要啟動，再開另一個終端執行 `status`。應顯示該次的待辦角色及交接單。

## Driving it with the CLI

| 操作 | 預期可見結果 |
|---|---|
| 讀取初始交接，提交帶正確 requestId 的研究回覆，再提交 Codex 實作回覆 | 待辦依次移交給 Codex、Antigravity。每次均能從新程序續讀。 |
| Antigravity 以 `changes_requested` 指出具體問題 | 待辦回到 Codex，使用舊交接單提交時被拒絕；以新的交接完成修正後重新驗收。 |
| 提交另一個角色的回覆，或重送已採納的回覆 | 命令失敗，已採納資料及目前階段保持原狀。 |
| 用標為 `fixture` 的回覆走完整輪，並另在獲授權的真實專案對話交接 | 回放狀態為 `rehearsed`。真實輪應可從研究對話、工程變更和獨立驗收記錄追溯，全部 fresh 的成功輪才是 `completed`。 |

針對狀態轉移的回歸命令為 `node --test tests/workflow.test.ts`。獨立驗收者另依上述表格操作 CLI，保留 run ID、終端輸出、各次交接及角色的實際證據。桌面測試須能讀取指定的專案會話。

## Gotchas

相同階段在退回後會產生新的 requestId。來源為 `historical` 的研究回覆能測交接，無法證明 Grok Bot 今天重查了資料。許可在個人工作區內查閱的材料，仍須按可共享範圍節選後再交給桌面 Bot。
