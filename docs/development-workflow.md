# 用 LangChain 接續一次產品迭代

> [P32 / P33](risk-passport/institutional-checkout.md) 由 Antigravity 设计英文官网与工作台。独立审查时分别留存 P32.log、P32-browser.log、P33.log 和原单重取结果。真实测试网地址读取与付款渠道分开报告。

> [2.7 链上监测](risk-passport/monitoring.md) · P25–P27 按监测、重算、恢复顺序复核。提交检查高度、前后分数、授权变化、已读结果和未测范围。

> [2.6 已购报告服务](risk-passport/lifecycle.md) 覆盖 P22–P24。提交独立验收时给出签名状态、变更事件与订单的关联、费用边界及 P22-P24.log。用随机隔离库回放更正、延长观察期和终止。Antigravity 负责工作台，另由独立验收人复测业务逻辑，按用户指定的 Review agent 交叉检查。真实历史订单只查原件与状态，不为验收撤销报告或发起新付款。

> [2.5 机构采购](risk-passport/commerce.md) 覆盖 P18–P21。交接须标明研究依据、支付网络与报告网络、原单和回执位置、重试与撤权检查。由 Antigravity 负责采购前端，Codex 走查三种角色及移动版。后端交由独立验收者在隔离测试库运行 `npm run verify:commerce`，不得因验收重发付款。按 `--commerce` 开启数据库总回归。

> [2.4 协议核验](risk-passport/protocol.md) 覆盖 P14–P17。交接保留样本、预期依据、原始快照摘要、测试及打印检查记录。前端与后端交叉验收，指定场景只报告实测范围。

[2.0 需求](risk-passport/PRD.md) 及 [2.1 评估](risk-passport/assessment.md) 对应 P8–P13。P13 单独核对评分、样本和旧版兼容性。P11 检查动态签发，P12 按功能页独立验证地址分母、外部见证和交互。研究交接应区分公开事实和商业假设。实现交接附 `npm run verify:product -- --chain` 的 summary.json 和排除项。独立验收重跑 P9，核查 P10 交易回执、原型限制及 P8 缺口。修改后重测受影响项。

每輪以一個可驗收的問題開始。Grok Bot 查證依據，Codex 實作，Antigravity 依功能頁獨立重跑。LangChain 的 LangGraph 在本機保存目前階段及各次回覆；關閉 CLI 後，可從同一輪的編號接續。[LangGraph 官方文件](https://docs.langchain.com/oss/javascript/langgraph/graph-api)

## 啟動和取回進度

使用 Node 24，在倉庫根目錄執行 `npm ci`。桌面交接使用已登入的專案對話，本機流程可在沒有模型 API key 的環境下執行。

以下範例使用同工作區內已整理的專案摘要與資料索引。若使用其他目錄，調整兩個變數即可；手上只有摘要時可省略 `--manifest`。

```sh
context_file='../工作流交接/项目上下文.md'
source_manifest='../工作流交接/资料索引.json'
node scripts/workflow/find-source.mjs "$source_manifest" '履约'
npm run workflow -- start review-01 --task '核對付款樣例的履約待評原因' --context "$context_file" --manifest "$source_manifest"
npm run workflow -- status review-01
```

每輪資料預設保存在被 Git 忽略的 `tmp/workflows/`。如改用 `--root` 指定資料夾，後續 `status` 與 `submit` 使用同一路徑。用新的輪次編號開始其他任務。

啟動後，該輪保存 `context.md` 和傳入的 `manifest.json` 副本。在本機從副本找原始資料時，`--workspace` 指向包含原始檔的 MetaEarth 工作區，預設目錄範例為 `node scripts/workflow/find-source.mjs tmp/workflows/review-01/manifest.json '履约' --workspace ..`。搜尋會對照索引的 SHA-256；檔案已變動的項目會列在 `skipped`。

新一輪開始前，可從 repo 根目錄執行 `python3 ../工作流交接/维护资料索引.py diff` 查看資料的新增、刪除與變更。確認後以 `refresh` 重建工作區的索引，再用 `check` 核驗。以往輪次保存的副本可供重播查閱。

## 三次交接

每次先讀 `status` 印出的階段、角色、`requestId` 和交接單路徑，再轉交該輪任務。

| 階段 | 在哪裡處理 | 應交回的依據 |
|---|---|---|
| Grok Bot 查證 | 在指定 Grok Bot 專案對話貼入本輪問題和可共享的摘錄。Grok 的工作區與本機分開，貼一個本機檔名無法讓它閱讀文件。 | 本輪實際回覆、可開啟的一手來源、適用範圍及未知項。市場和協議論斷依 [research-claim-check](../.agents/skills/research-claim-check/SKILL.md) 核對。 |
| Codex 實作 | 在倉庫定位功能頁、相關程式和先前證據。先確定資料欄位與使用者可觀察的結果，再完成改動及自測。 | 變更位置、使用者入口、自測命令及實際結果。 |
| Antigravity 驗收 | 在對應 Antigravity 專案對話提交本輪交接單與可讀的變更位置，用 [verify-spec2ship](../.agents/skills/verify-spec2ship/SKILL.md) 重跑受影響的 [功能頁](../.agents/skills/verify-spec2ship/features/README.md)。 | 驗收者親自執行的命令或介面操作、觀察值、證據位置及結論。退回時寫明失敗條件，可重現的問題回到 Codex 修正。 |

桌面交接可由操作者進行，也可由 Codex 按使用者授權透過 CUA 操作指定對話。CLI 負責保存交接與驗收狀態。寄出與收件須在相應桌面當場確認。Grok Bot 與 Antigravity 各自沿用已登入的桌面會話。

## 把已收到的回覆帶回同一輪

將當前角色的實際回覆整理成一份本機 JSON。以下示意欄位；`requestId` 換成此次 `status` 的值，`summary` 和 `evidence` 填入本次作業的內容。每個階段重新讀取交接單。

```json
{
  "requestId": "<此次的 requestId>",
  "role": "grok-bot",
  "origin": "fresh",
  "decision": "done",
  "summary": "<研究者本輪的結論和限制>",
  "evidence": ["<可複核的原始來源、回覆或檔案位置>"]
}
```

```sh
npm run workflow -- submit review-01 --response /path/to/reply.json
npm run workflow -- status review-01
```

`role` 依階段為 `grok-bot`、`codex`、`antigravity`。本輪實際作業填 `fresh`，拿舊回覆重播填 `historical`，合成測試資料填 `fixture`。由操作者如實註明來源，JSON 欄位本身不能認證桌面帳號。Antigravity 要求修改時填 `changes_requested`，修正和複驗各自取得新的交接單。全程以本輪實際回覆走完才記 `completed`；舊資料或合成回覆走完記 `rehearsed`。

## 保留 pstack 及研究依據

已釘選的 pstack 版本與技能索引在 [PSTACK-VERSION](../.agents/skills/PSTACK-VERSION) 和[共用技能目錄](../.agents/skills/README.md)。功能變動時同步更新驗收頁，用 [prove-it-works](../.agents/skills/principle-prove-it-works/SKILL.md) 實際走一次使用者入口。重複發生的錯誤按 [correct](../.agents/skills/correct/SKILL.md) 修到資料結構、檢查或測試，再以 [maintain-verification-skill](../.agents/skills/maintain-verification-skill/SKILL.md) 核對功能頁仍反映實際行為。

歷史討論可作背景，結論應連回當時的原始資料。私有逐字稿、內部報告和客戶材料保存在本機。對外或跨團隊交付時，依[交接單模板](handoff-template.md) 摘出可共享的證據和待核事項。

### P38–P40 评分闭环

本地执行 `npm run verify:product -- --chain --commerce`，独立测试库与 Anvil 验收签发、故障恢复与签收。公网另按 [P40](../.agents/skills/verify-spec2ship/features/feed-check.md) 核对签收。按版本保存公开凭据。机构会话和未确认任务仅留在受限运行目录。

### P34–P37 验收分层

[P37 评分登记](../.agents/skills/verify-spec2ship/features/score-registry.md) 在 pstack 本地 `--chain` 回归加入 P37-local。公开链验收另行运行 `npm run registry:verify`，检查两笔部署、三笔状态变更与三笔借贷判断，另附手机和桌面截图。

[P36 云端采购与 ME 结算](../.agents/skills/verify-spec2ship/features/hosted-me.md) 从公网英文工作台开始，凭签名报价、交易、签发证明和再次下载结果验收。旧网络的历史订单单独复验，金额按原币种核算。

pstack 的交付证据分为 [P34 云端运行](../.agents/skills/verify-spec2ship/features/harbor-monitor.md)和 [P35 测试支付](../.agents/skills/verify-spec2ship/features/me-x402.md)。`npm run verify:product -- --chain --commerce` 只对本地支付与监测回归负责。云端另看定时执行、两次检查高度及原订单签名状态。链上实付须有公开交易回执和原单验签。保留签发时的原文件与独立检查结果，禁止将测试账户目录加入证据包。

### P41–P44 机构评估的 pstack 路径

先固定机构、消费合约、付款方和委托限额。用 `npm run verify:product -- --chain --commerce` 跑本地回归，检查 P41-P44-local.log。独立验收分别记录授权和付款事件、回调版本、下一次成功扫描。部署使用分组提交的演示分支。上线后按[借贷集成说明](risk-passport/assessments.md)独立回放，另行提交脱敏回执。私有报告不进 PR。
