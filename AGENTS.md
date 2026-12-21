# AGENTS.md — Spec2Ship

這份檔案是**地圖**，不是手冊：只放硬性規則和入口連結。Codex（ChatGPT Desktop）和 Antigravity 都會自動讀根目錄的 `AGENTS.md`；細節按需打開對應檔案，不要整包讀進上下文。

目前迭代為[指定地址鏈上行為報告](docs/risk-passport/PRD.md)，交付 HTML 與 PDF。自願憑證實驗及系統邊界見[架構](docs/risk-passport/architecture.md)。

## 1. 硬性規則（違反即退回）

1. **這是公開 repo。** 不提交：金鑰（`GEMINI_API_KEY` 等任何 key/token）、訪談紀錄、潛在客戶名單與聯絡方式、內部評分、路演草稿。這些放私有 repo `Spec2Ship-private`。`scripts/kb_lint.py` 會擋 `confidential: true` 的檔案。
2. **不直接推 `main`。** 一律開分支 + PR。分支前綴：`feat/` `fix/` `research/` `kb/` `skill/` `chore/`。
3. **寫碼的代理不驗收自己的碼。** GPT/Codex 寫，Antigravity 用 `.agents/skills/verify-spec2ship/` 驗；反之亦然。驗收結論寫在 PR 裡，附證據。
4. **每個事實要有來源。** 寫進 `knowledge/` 的數字或論斷，必須引用 `knowledge/sources/registry.md` 裡的來源 ID（如 `[S-0007]`），並標 `事實 / 推斷 / 不確定`。
5. **踩坑先記錯題本。** 遇到錯誤、被人糾正、或查證時發現前人錯誤，先在 `knowledge/lessons/LESSONS.md` 加或更新一條（見該檔規則）。不要直接改 AGENTS.md 加新規則。
6. **對外動作要人批准。** 不寄信、不發訊息、不發文、不部署主網、不花錢。
7. 提交前跑：`python3 scripts/kb_lint.py`（必須 exit 0）。

## 2. 入口

| 任務 | 先讀 |
|---|---|
| 開發一個功能 | `docs/collaboration.md` §4 → `.agents/skills/verify-spec2ship/features/README.md` |
| 啟動或接續 Grok Bot、Codex、Antigravity 的迭代 | [LangChain 工作流](docs/development-workflow.md) |
| 驗收別人的 PR | `.agents/skills/verify-spec2ship/SKILL.md` |
| 查調研結論 | `knowledge/index.md`（先讀 index 再鑽頁面） |
| 新增／修改資料來源 | `knowledge/sources/README.md` |
| 做決策或推翻決策 | `knowledge/decisions/README.md` |
| 記錄踩坑、晉升技能 | `knowledge/lessons/LESSONS.md`、`.agents/skills/README.md` |
| 交接給下一個工具或人 | `docs/handoff-template.md` |

## 3. 開發方法（pstack）

- 用 pstack 的思路：先定資料形狀再寫碼；每個使用者看得到的功能都要在 feature map 有一頁；完成前用驗收技能實際跑一遍並留證據。
- 同一類錯誤出現第二次：照 pstack `/correct` 的順序修——先改架構，再加型別／lint／CI 檢查，再加測試，最後才寫文件規則。
- pstack 本體是 Cursor 外掛；本 repo 需要的幾個技能用 `scripts/vendor-pstack.sh` 複製到 `.agents/skills/`，讓 Codex 和 Antigravity 都讀得到。

## 4. 規則與執行方式對照表

（`/correct` 要求：每條規則要寫清楚由什麼強制。只有「人工」的規則，重犯一次就要往上升級。）

| 規則 | 強制方式 |
|---|---|
| 不提交機密 | `.gitignore` + `kb_lint.py` 檢查 `confidential: true`；GitHub secret scanning（待開啟） |
| 事實要有來源 ID | `kb_lint.py` 檢查 research/decisions 頁面引用的 `S-xxxx` 都存在於 registry |
| index 和檔案一致 | `kb_lint.py` 檢查 knowledge 下每個 .md 都在 index.md 有連結、連結都不壞 |
| 錯題本滿 3 次必須處理 | `kb_lint.py`：`seen >= 3` 且仍是 `candidate` → 失敗 |
| 不推 main | GitHub branch protection（待 repo 擁有者開啟） |
| 寫碼者不自驗 | 人工（PR 模板必填「驗收者」）— 待升級 |
