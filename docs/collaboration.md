# Spec2Ship 協作與知識架構

> 狀態：草案 v1（2026-11-30）。由 Grok Bot 起草，待 mang sheng 和兩位同事確認後生效。
> 一句話：**GitHub 是唯一的真相來源，Markdown 是唯一的格式，PR 是唯一的交接方式。** 人和 AI 讀寫同一套檔案，所以想法、決策和資料來源天然同步。

## 1. 設計原則（每條都來自別人實際踩過的坑）

| 原則 | 為什麼 | 出處 |
|---|---|---|
| 記憶放在自己擁有的純 Markdown 裡，模型只是可替換的 CPU | 各工具的記憶各自封閉，換工具就要重講一遍 | Chase Lu, [How I Gave My AI Coding Agents a Shared Memory](https://x.com/ChaseLuBuildLab/status/2126730356422488150)（2026-11-28） |
| 根目錄規則檔要薄，只當地圖；細節按需載入 | 規則越塞越多，Agent 反而越笨 | ZShipZuck, [「地圖 + 錯題本」](https://x.com/ZShipZuck/status/2125142243942219990)（2026-11-24） |
| 知識「編譯一次、持續維護」，而不是每次 RAG 重新拼湊 | RAG 不累積；index.md 在約 100 份來源、數百頁的規模下就夠用 | Karpathy, [LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) |
| 踩坑先進錯題本，重複出現才晉升成永久規則或技能 | 每次踩坑都加規則，兩個月後規則就爛掉 | ZShipZuck（同上）；宝玉 [lessons.md + 定期重構 Skill](https://x.com/dotey/status/2123667995570413718)（2026-11-20） |
| 能寫成檢查的就不要寫成文字規則 | 文字規則沒人強制；lessons.md 多數條目最後都該變成檢查 | pstack `principle-encode-lessons-in-structure`、`/correct`；[Dhrupo_nil](https://x.com/Dhrupo_nil/status/2116919698629771758) |
| 寫的人和驗的人分開；驗收者用零上下文 | 深上下文的作者看不到自己的盲點 | Google [Elephant-Goldfish Model](https://github.com/google/elephant-goldfish-model)；X 上 Codex 寫 / Antigravity 審的實際流程（[cemalbuilds](https://x.com/cemalbuilds/status/2126447158992011408)、[JefferFelizardo](https://x.com/JefferFelizardo/status/2126485710941073808)） |
| 驗收標準放在被驗收者改不到的地方 | Agent 自己能改驗收標準，跑幾輪就會悄悄放寬 | [Suchuanyi 回覆宝玉](https://x.com/Suchuanyi/status/2123756096783523928) |
| 決策要留檔：背景、決定、後果 | 新人和 AI 都需要知道「為什麼」，不只是「是什麼」 | Michael Nygard, [Documenting Architecture Decisions](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)；[adr.github.io](https://adr.github.io) |

## 2. 角色與擁有權

### 2.1 AI 工具

| 工具 | 職責 | 寫入範圍 | 不做 |
|---|---|---|---|
| **Grok Bot**（含調用 Gemini） | 所有搜尋、調研、市場與需求驗證、來源查證；知識庫維護（ingest / lint）；起草 ADR | `knowledge/**`、`research/` 分支的 PR；私有 repo 的訪談整理 | 不改產品程式碼；不對外聯繫 |
| **ChatGPT Desktop（GPT / Codex）** | 主要開發：資料模型、合約、評分演算法、API、Demo 前端；為新功能寫 feature map 頁 | `src/**`、`contracts/**`、`tests/**`、`.agents/skills/verify-spec2ship/features/**` | 不自己驗收自己的 PR；不改 `knowledge/sources` 的既有條目 |
| **Google Antigravity** | 驗收 GPT 的開發：照 verify 技能跑 Demo 流程、留證據、寫審查意見；必要時補測試 | PR 審查留言、`tests/**`（只加不刪）、`verify-spec2ship` 的 harness 修正 | 不改被驗收 PR 的產品邏輯（發現問題就退回） |
| **Gemini**（經 Grok Bot 或直接用） | 第二意見：反向挑錯、交叉查證 | 不直接寫 repo；結論由 Grok Bot 整理並標註「Gemini 意見，未即時查證」或附來源 | — |

> ⚠️ 不確定：X 上有開發者稱 Google 認為「讓另一個 Agent 自動觸發 Antigravity」違反其消費者條款（[IvoKohler9, 2026-11-16](https://x.com/IvoKohler9/status/2122386718116794787)）。我們沒查到官方原文。**在確認前，Antigravity 的驗收由人手動觸發**（把 PR 連結貼給它），不寫自動化腳本去驅動它。

### 2.2 人（三位）

| 人 | GitHub | 職責 |
|---|---|---|
| mang sheng | @3956ray | 方向、優先級、最終決策：批准 / 否決 ADR；週同步主持 |
| 同事 A | @dalaoyuan2020 | 審核並合併所有 PR（程式碼、知識庫、技能） |
| 同事 B | @Jennykowk-sudo | 審核並合併所有 PR（程式碼、知識庫、技能） |

- mang sheng、同事 A、同事 B 都已寫進 `.github/CODEOWNERS`，對整個 repo 有審查權，GitHub 會自動請他們審 PR（需有 repo 寫入權限才生效）。`AGENTS.md`、`knowledge/decisions/` 和驗收技能的修改由 mang sheng 審。
- 原則：**AI 可以起草和開 PR，只有人能合併。** 任一位同事審過即可合併；ADR 改成 `accepted`、方向性的變更，必須由 mang sheng 批准。
- 為避免兩人同時改同一份結論：開始審一個 PR 前，先在 PR 上把自己設為 reviewer 或留言「我來審」。

## 3. 檔案放在哪裡

### 3.1 本機共用根目錄 `/Users/mili/Documents/MetaEarth/`

```
MetaEarth/
├── Spec2Ship/             ← 公開 repo 的 clone（程式碼 + 可公開的知識庫）。所有人、所有 AI 都在這裡工作
├── Spec2Ship-private/     ← 私有 repo 的 clone（訪談、客戶名單、內部評分、路演草稿、未公開數字）
│   ├── interviews/
│   ├── pipeline/          ← 潛在付費方與聯絡狀態
│   ├── pitch/
│   └── research/          ← 含機密的調研（結構同公開 knowledge/research）
├── inbox/                 ← 只在本機：原始下載、截圖、PDF。整理後的內容才進 repo
└── README.md              ← 本機地圖：指向上面三處
```

- **為什麼分兩個 repo：** `Spec2Ship` 目前是公開的（2026-11-30 查證）。黑客松評審可能要看程式碼，所以程式碼 repo 保持公開；機密資料不能跟著公開，就放私有 repo。兩邊目錄結構一致，頁面可以互相引用（私有頁面用相對路徑 `../Spec2Ship-private/...`，公開頁面**不能**連到私有頁）。
- **同事怎麼同步：** 三人都 clone 兩個 repo 到自己電腦的同名資料夾。不靠網盤同步 `.git` 資料夾（容易衝突）。
- **`inbox/` 不同步**：原始材料各自保留；要共享就整理成 `knowledge/` 頁面並在 `sources/registry.md` 登記。

### 3.2 公開 repo `Spec2Ship` 的結構

```
Spec2Ship/
├── AGENTS.md                      ← 所有 AI 的共同規則（薄地圖）
├── README.md / CHANGELOG.md
├── .agents/skills/                ← Codex 和 Antigravity 都會自動讀這裡的技能
│   ├── README.md                  ← 技能清單與晉升規則
│   ├── verify-spec2ship/          ← 驗收技能 + features/ 功能地圖
│   └── research-claim-check/      ← 第一個晉升的技能（查證一條論斷）
├── .github/                       ← PR 模板、CODEOWNERS、CI（workflows/kb-lint.yml）
├── docs/
│   ├── collaboration.md           ← 本文
│   ├── onboarding.md              ← 新人 30 分鐘上手
│   ├── handoff-template.md        ← 工具之間、人之間的交接單
│   └── sync/                      ← 每週同步紀錄 YYYY-Www.md
├── knowledge/                     ← LLM Wiki
│   ├── SCHEMA.md                  ← Wiki 規則（給 AI 的維護說明）
│   ├── index.md                   ← 目錄：每頁一行摘要。查詢先讀它
│   ├── log.md                     ← 只追加的時間線
│   ├── glossary.md                ← 統一用詞（Risk Passport、ME ID…）
│   ├── decisions/                 ← ADR
│   ├── research/                  ← 調研頁（有來源、有信心標記）
│   ├── sources/                   ← 來源登記 + 產品資料源登記
│   └── lessons/LESSONS.md         ← 錯題本
├── scripts/                       ← kb_lint.py、vendor-pstack.sh
├── src/ contracts/ tests/         ← 開發開始後由 GPT 建立
└── LICENSE
```

## 4. 工作流程

### 4.1 調研流程（Grok Bot 主責）

1. 問題進來（人在聊天裡問，或 issue）→ Grok Bot 先讀 `knowledge/index.md`，看是否已有答案。有就直接引用，並檢查來源是否過期。
2. 沒有 → 搜尋（X、Web、GitHub、官方文件），必要時請 Gemini 反向挑錯。
3. 每個新來源先登記進 `knowledge/sources/registry.md`（拿到 `S-xxxx` ID）。
4. 寫或更新 `knowledge/research/<topic>.md`：結論分「事實 / 推斷 / 不確定」，每條引用來源 ID。
5. 更新 `index.md` 一行摘要，`log.md` 追加一條。
6. 如果結論會改變方向 → 起草 ADR（狀態 `proposed`）。
7. 開 `research/<topic>` 分支的 PR，由任一位同事審核後合併（改變方向的結論需 mang sheng 批准）。

### 4.2 開發流程（GPT 寫 → Antigravity 驗）

1. 人開 issue 或在 ADR 裡定好要做的功能。
2. **GPT/Codex**：先在 `.agents/skills/verify-spec2ship/features/` 寫或更新這個功能的頁（使用者怎麼用、怎麼驗、什麼結果算成功），再寫碼。分支 `feat/<slug>`。
3. GPT 開 PR，填 PR 模板：改了什麼、對應哪個 feature 頁、自測證據、交接給驗收者的說明。
4. **人**把 PR 連結交給 **Antigravity**（手動觸發，見 2.1 的不確定）。Antigravity 只讀 PR、AGENTS.md 和驗收技能（零上下文的「金魚」角色），照 feature 頁實際跑一次，把證據摘要和結論（通過 / 退回 + 理由）留言到 PR。
5. 退回 → GPT 修 → 回到第 4 步。通過 → 任一位同事審核後合併，更新 CHANGELOG。
6. 過程中任何錯誤、被糾正、或驗收發現的問題 → 記一筆到 `LESSONS.md`。

### 4.3 交接

- 交接一律寫在 PR 描述或 issue 留言裡，格式見 [handoff-template.md](handoff-template.md)。**不靠聊天記錄交接**：聊天記錄只有當事工具看得到。
- Grok Bot 在 box 上作業；它無法直接寫到任何人的 Mac。它的產出透過 GitHub PR 進 repo，大家 `git pull` 就同步了。

## 5. 同步與對齊（三個人 + 三個工具）

| 頻率 | 動作 | 產出 |
|---|---|---|
| 每次合併 | 有產品影響 → `CHANGELOG.md`；知識變動 → `knowledge/log.md` | 自動累積的時間線 |
| 每天（非同步，5 分鐘） | 每人看 `git log --since=yesterday` 和 `log.md` 最後 10 條；有疑問在 PR 或 issue 留言 | 無需開會 |
| 每週一次（30 分鐘） | 用 `docs/sync/YYYY-Www.md` 模板：本週決策、新事實、推翻的結論、待決問題、錯題本晉升審核、下週分工 | 一頁紀錄，進 repo |

對齊的三個工具：
- **ADR**（決策是什麼、為什麼、證據在哪）——任何人想推翻一個方向，必須寫新 ADR 取代舊的，不能直接改。
- **來源登記**（所有人用同一個 `S-xxxx` 引用同一份資料，數字改了只改一處）。
- **glossary**（統一說法：是 Risk Passport 不是 Visa Passport；是「評地址背後的人」不是「第一個評 Agent」）。

## 6. 知識庫：選 Markdown LLM Wiki，向量檢索先不上

**決定：** 先用 Karpathy 式 Markdown Wiki（`index.md` + `log.md` + 頁面 + 來源登記），用 `rg`（ripgrep）全文搜尋。向量檢索等觸發條件出現再加，而且加的是本機混合檢索工具 [qmd](https://github.com/tobi/qmd)（BM25 + 向量 + LLM 重排，CLI 和 MCP 都有），不是另建向量資料庫服務。

**理由：**
1. **規模：** 目前調研文件約十幾份。Karpathy 原文說 index.md 在「約 100 份來源、數百頁」的規模下就很好用，不需要 embedding RAG。
2. **三個工具 + 三個人都要能讀：** Codex、Antigravity、Grok Bot、Obsidian、GitHub 網頁都能直接讀 Markdown；向量庫需要每個工具都接同一個服務，增加設定和故障點。
3. **可審查：** 知識變更走 PR，能 diff、能回滾、能看誰改的。向量庫裡的內容沒有 diff。
4. **我們的痛點是「零散、重複、證據難追」，**不是「找不到」。這要靠結構（來源 ID、信心標記、ADR）解決，向量檢索解決不了。

**加向量檢索的觸發條件（任一滿足就開 ADR 討論）：**
- `knowledge/` 超過約 150 頁，或 `index.md` 超過約 25 KB；
- 錯題本裡出現 2 次「Agent 沒找到 wiki 裡已有的答案」。

## 7. 同類問題出現 2–3 次 → 沉澱成技能或檢查

規則細節在 [knowledge/lessons/LESSONS.md](../knowledge/lessons/LESSONS.md)。摘要：

1. **記錄：** 任何人或 AI 遇到錯誤、被糾正、或查證發現錯誤，先查錯題本有沒有同一條（同 `key`）。有 → `seen +1` 並加一筆證據；沒有 → 新增 `candidate`。
2. **門檻：** 在**不同日期或不同任務**中出現第 2 次 → `promotion_pending`（下次週同步必須討論）；第 3 次 → 必須處理，`kb_lint.py` 會讓 CI 失敗直到它被晉升或標成 `rejected`。同一任務內反覆重試只算 1 次。
3. **晉升到哪（照 pstack `/correct` 的順序，能往上就不往下）：**
   1. 架構：讓錯誤寫不出來（例：來源只能用 ID 引用）。
   2. 檢查：lint / CI / 型別（例：`kb_lint.py` 新規則）。
   3. 測試。
   4. **技能**（`.agents/skills/<name>/SKILL.md`）：需要判斷力、多步驟的流程，例如「查證一條論斷」「訪談整理」。
   5. AGENTS.md 一行規則：最後手段。
4. **誰晉升：** 讓計數到門檻的那個工具起草（開 `skill/<name>` 分支 PR），該區域的人類擁有者批准。高風險（資金、安全、合約、對外發言）的規則一律要人批准，不自動合併。
5. **上限：** AGENTS.md 硬規則不超過 15 條；技能總數超過 20 個就先合併或淘汰再加新的。
6. **定期瘦身：** 每兩週由一個**乾淨上下文**的 Agent（不是寫那些規則的同一個會話）對照錯題本刪冗餘，刪完重跑 `kb_lint.py` 和測試（宝玉與 [ShenfuX](https://x.com/ShenfuX/status/2123675919047090603) 的經驗）。

## 8. pstack + feature map + 驗收技能怎麼放進來

- pstack 是 Lauren Tan 的 Cursor 外掛（MIT）。它的 `create-verification-skill` 會生成專案自己的驗收技能和 **feature map**（每個使用者功能一頁：子功能、使用者怎麼到達、怎麼用工具驅動、陷阱）；`maintain-verification-skill` 負責定期讓 map 跟程式碼保持一致；`/correct` 把重複錯誤升級成架構或檢查；`/reflect` 從對話中挖出可沉澱的教訓。
- pstack 預設把驗收技能寫在 `.cursor/skills/`，但我們的開發工具是 Codex 和 Antigravity。兩者的官方文件都寫明會讀 repo 裡的 `.agents/skills/`（[Codex](https://developers.openai.com/codex/skills)、[Antigravity](https://antigravity.google/docs/skills)），也都讀根目錄 `AGENTS.md`（[Codex](https://developers.openai.com/codex/guides/agents-md)、[Antigravity rules](https://antigravity.google/docs/rules)）。所以：**驗收技能放 `.agents/skills/verify-spec2ship/`**，pstack 需要的技能用 `scripts/vendor-pstack.sh` 從 [cursor/plugins](https://github.com/cursor/plugins/tree/main/pstack) 複製一份到 `.agents/skills/pstack-*/`。
- 對應關係：
  - **feature map** = 我們 Demo 流程的每一步（查檔案 → 拿額度 → 表現好額度提高 → 新開 Agent 額度不變 → 違約後凍結）。GPT 寫功能前先寫頁，Antigravity 照頁驗。
  - **驗收技能** = Antigravity 的工作說明書；`verify-spec2ship/SKILL.md` 的任何修改都要 mang sheng 審（寫在 CODEOWNERS），避免寫碼的一方順手放寬驗收標準。
  - **錯題本 → `/correct`** = 第 7 節的晉升階梯。
- 目前還沒有程式碼，`verify-spec2ship` 只是骨架。等第一個可跑的 Demo 出來，由 GPT 用 create-verification-skill 的步驟生成完整版並**實際跑通一次**，才算可用。

## 9. 來源與資料源登記

- `knowledge/sources/registry.md`：調研引用的所有來源（網頁、文件、X 貼文、報告）。每個來源一個 ID，記類型（一手／二手／社群）、可信度（A–D）、發布日、存取日、被哪些頁引用。
- `knowledge/sources/data-sources.md`：產品會用到的資料源（ME RPC、ME ID、Etherscan、Aave/Compound 事件、制裁名單 API、Hyperliquid API…），記用途、存取方式、費用、限制、狀態（已驗證 / 未驗證）。
- 研究結論只能引用登記過的來源；同一個數字被更正時（例如 Maple 抵押率以官網透明度頁為準），只改 registry 和一個研究頁，其他頁靠 ID 自動跟上。

## 10. 機密與安全

- 公開 repo 不放：金鑰、訪談、客戶名單、內部評分、未公開數字。`kb_lint.py` 會擋任何 frontmatter 有 `confidential: true` 的檔案。
- 建議 repo 擁有者開啟：branch protection（main 需要 1 個審查）、secret scanning、push protection。
- `GEMINI_API_KEY` 等只放在各自機器的環境變數或密碼管理器，任何文件、log、PR 都不出現值。
