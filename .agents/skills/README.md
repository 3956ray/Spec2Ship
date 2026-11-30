# 技能（Skills）

這個資料夾放**所有工具共用**的技能。Codex（ChatGPT Desktop）和 Antigravity 都會自動掃描 repo 的 `.agents/skills/`（見 `knowledge/sources/registry.md` 的 S-0004、S-0005）；Grok Bot 透過 repo clone 讀取。一個技能一個資料夾，裡面必須有帶 frontmatter（`name`、`description`）的 `SKILL.md`。

> 為什麼不是根目錄的 `skills/`：兩個開發工具的官方預設位置都是 `.agents/skills/`，放這裡不用額外設定。

## 目前的技能
| 技能 | 用途 | 來源 | 擁有者 |
|---|---|---|---|
| [verify-spec2ship](verify-spec2ship/SKILL.md) | 驅動 Spec2Ship Demo、留證據、驗收 PR（含 feature map） | pstack create-verification-skill 的格式（骨架，待第一個 Demo 後生成完整版） | mang sheng |
| [research-claim-check](research-claim-check/SKILL.md) | 查證一條論斷並寫進知識庫 | 自建，由錯題本 LE-001 晉升 | 同事 A / 同事 B |
| pstack 子集（執行 `scripts/vendor-pstack.sh` 後出現） | create/maintain-verification-skill、correct、reflect 等 | [cursor/plugins](https://github.com/cursor/plugins/tree/main/pstack)，MIT | — |

## 新技能從哪來
**只從錯題本晉升**（`knowledge/lessons/LESSONS.md`）：同類問題在不同日期或任務出現 2–3 次，而且無法用架構、lint 或測試解決（需要判斷力或多步驟）時，才做成技能。不憑感覺預先建空技能。

## 晉升步驟
1. 開分支 `skill/<name>`。
2. 寫 `SKILL.md`：frontmatter 的 `description` 要寫清楚**什麼情況下用**（工具靠它決定要不要載入）。正文寫步驟、驗收標準、一個失敗範例。
3. 第一次使用當測試：在 PR 裡附一次實際執行的紀錄。
4. 錯題本條目改 `status: promoted`、填 `promoted_to`，`knowledge/log.md` 追加 `promote | …`。
5. 任一位同事審核後合併；涉及資金、安全、合約、對外發言的技能一律 mang sheng 批准。

## 上限與瘦身
- 技能總數（不含 pstack 子集）超過 20 個，先合併或淘汰再加。
- 每兩週由乾淨上下文的 Agent 檢查：有沒有重疊、過時、或已經被 lint 取代的技能。
