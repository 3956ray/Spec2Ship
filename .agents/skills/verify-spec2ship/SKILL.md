---
name: verify-spec2ship
description: Verify the Spec2Ship Risk Passport by driving its read-only address and ME ID CLI, checking delegation evidence, or reviewing the existing institutional Markdown sample. Use before handing off or independently accepting a change.
---

# 驗證 Spec2Ship

從 [功能地圖](features/README.md) 選取受影響路徑。作者先自測；獨立驗收者在待審分支重跑並記錄結論。

## Launch

在 repo 根目錄使用 Node 24 及 Python 3.9+。CLI 每次查詢即啟動並退出，可平行執行。查詢不需要安裝套件；型別檢查需先執行 `npm ci`。

```sh
node src/cli.ts --help
```

## Doctor

```sh
node src/cli.ts --dataset testnet --address me1hjgw84q08gy9h09kuwl6nds5h92ggvj70w5rq7
```

預期退出碼 0、network 為 mechain_400-1、throughHeight 為 5488828；觀察到一筆 settled，缺少已接受的任務指令。這條指令驗證本機可讀的存檔資料。若結果意外，重跑此檢查，檢查 Node 版本及所處分支。

## Drive

```sh
python3 .agents/skills/verify-spec2ship/scripts/drive.py
npm run typecheck
npm test
python3 scripts/kb_lint.py
```

drive 逐一呼叫正常 CLI，驗證真實摘錄、合成案例的兩個入口、身份邊界、空結果、未知主體、互斥參數和重播。逐筆判定的失敗、待核與衝突用例另見 tests。F7 沿用[機構報告頁的預覽驗收](features/institution-sample.md)。

## Evidence

驗收 Grok Bot、Codex 與 Antigravity 的交接時，依 [P6 工作流驗收頁](features/development-workflow.md) 從 CLI 啟動一輪，核對各階段的實際收件、回覆來源與結束狀態。

drive 會印出本次唯一證據目錄，內含完整命令、標準輸出、錯誤與退出碼。驗收摘要應列功能 ID、資料來源、期望、實際值及未驗證範圍。測試網摘錄可點 JSON 中的 source 回查；合成案例只用來驗證政策。F7 另記兩欄的數值及展開明細的結果。

## Cleanup

CLI 退出即釋放資源。drive 保留 .agents/skills/verify-spec2ship/evidence/ 內的記錄供重看；該目錄受 gitignore 排除。正式驗收在待審分支使用獨立環境重跑。

## EVM 存证

使用 Node 24、项目锁定的 solc-js 及 PATH 中的 Anvil。从仓库根目录运行 `npm ci`、`npm run evm:build`、`npm run evm:demo`。检查结果目录的地址报告两版、模拟 ME ID 报告、回执和 verification.json。分别核对到账余额差、角色、任务计数、摘要及版本事件。脚本只在新启动的本机节点执行写入，退出时关闭自己的节点，保留证据。运行 `npm run evm:probe -- <结果目录>/passport-v2.json` 可向公开测试网发起只读兼容性核验。
