# 錯題本（LESSONS）

所有人和所有 AI 共用一本。做法參考 [S-0010]、[S-0011] 與 pstack `/correct`。

## 什麼時候記
- 出錯（開發錯誤、查證錯誤、引用錯誤）、被人糾正、驗收被退回、同一件事要第二次解釋。
- **調研和開發都記在這裡**，用 `area` 區分。

## 怎麼記
1. 先 `rg "key: <你想的 key>" knowledge/lessons/LESSONS.md` 或搜關鍵字，找同類條目。
2. 有 → `seen` +1，`seen_on` 加日期，`evidence` 加一筆。**同一任務內重試只算一次。**
3. 沒有 → 在「條目」最後新增，編號取下一個。
4. 只寫一句可檢查的規則、根因、證據和驗證方法。**不貼原始報錯堆疊、不寫金鑰、不寫客戶資訊。**

## 門檻（`scripts/kb_lint.py` 會檢查）
| seen | 狀態 | 要做什麼 |
|---|---|---|
| 1 | `candidate` | 只記錄 |
| 2 | `promotion_pending` | 下次週同步必須討論晉升到哪 |
| ≥3 | 必須是 `promoted` 或 `rejected` | 否則 CI 失敗 |

晉升目標依序（能往上就不往下）：架構 → 檢查/lint/CI → 測試 → 技能（`.agents/skills/`）→ AGENTS.md 一行規則。晉升時填 `promoted_to`。涉及資金、安全、合約、對外發言的晉升一律要人批准。

## 條目模板
```markdown
### LE-NNN <一句話規則（可檢查）>
- key: <short-slug>
- area: research | dev | collab
- status: candidate
- seen: 1
- seen_on: [YYYY-MM-DD]
- rule: <要做什麼 / 不要做什麼>
- cause: <根因>
- evidence:
  - YYYY-MM-DD <任務或 PR>：<發生了什麼>
- check: <怎麼確認遵守了：指令、lint 規則或清單>
- promoted_to: null
```

## 條目

### LE-001 數字類論斷要引用一手來源並寫存取日，引用前重新打開
- key: stale-or-secondary-number
- area: research
- status: promoted
- seen: 4
- seen_on: [2026-11-30]
- rule: 引用任何數字前，打開一手來源確認當前值，登記存取日；二手文章的數字只當線索。
- cause: 沿用舊文章或二手轉述的數字，沒有回到一手來源，或把累計量當存量。
- evidence:
  - 2026-11-30 市場驗證：Maple syrupUSDT 抵押率引 2025-10 文章的 140%，官網透明度頁當日為 127.2%（由產品發現）。
  - 2026-11-30 方向報告：舊版「無抵押只佔 0.28%」錯誤，已更正。
  - 2026-11-30 方向報告：舊版「x402 一個月 145 萬美元」錯誤，已更正。
  - 2026-11-30 市場調研：Credit Coop「25 億美元」是 2023 年以來累計量，當前在貸約 900 萬。
- check: `kb_lint.py` 檢查引用的 `S-xxxx` 都已登記；registry 的「存取日」欄必填；技能 `research-claim-check`。
- promoted_to: [.agents/skills/research-claim-check/, sources/registry.md 的存取日欄位]

### LE-002 專有名詞先查用詞表，不憑記憶或語音辨識
- key: naming-confusion
- area: collab
- status: promoted
- seen: 3
- seen_on: [2026-11-30]
- rule: 產品名、協議名、鏈名先對 `knowledge/glossary.md`；不在表內的先查證再加入。
- cause: 語音輸入和相似名稱造成混淆。
- evidence:
  - 2026-11-30：「Visa Passport」應為 Risk Passport。
  - 2026-11-30：「Create Protocol」應為 Cred Protocol。
  - 2026-11-30：搜到的 `.me` Agent 協議在 Solana 上，與 ME Network 無關。
- check: glossary.md 存在並被 onboarding 第一步引用。
- promoted_to: [knowledge/glossary.md]

### LE-003 Gemini 未聯網時的意見不能當事實
- key: gemini-unverified
- area: research
- status: candidate
- seen: 1
- seen_on: [2026-11-30]
- rule: Gemini 搜尋額度用完或未聯網時，它的意見一律標「不確定 — Gemini 意見，未即時查證」。
- cause: 交叉檢查時 Gemini 搜尋額度用盡，只能用模型內知識。
- evidence:
  - 2026-11-30 方向報告：Gemini 指出「鏈上歷史預測還款能力可能偏弱」，無即時來源。
- check: 人工（SCHEMA.md 信心標記一節）。
- promoted_to: null

### LE-004 主體關聯須有明確的登記依據
- key: unsupported-subject-link
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-10]
- rule: 用顯式登記關係建立報告跳轉，主體欄位按 kind 和 value 讀取。
- cause: 通用字串轉換使不同主體得到相同的文字。
- evidence:
  - 2026-12-10 客戶工作台初稿把退款報告與其他地址及模擬樣本錯誤相連。已修正並獨立重跑。
- check: `scripts/verify-customer.mjs` 檢查退款的關聯數為零，指定 ME ID 的關聯僅為登記的主、子地址。
- promoted_to: null

### LE-005 驗簽結果和畫面中的簽發資料須來自同一份回執
- key: verified-receipt-metadata
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-10]
- rule: 校驗實際收到的報告、附件和回執，顯示已驗證的元資料。
- cause: 網頁同時載入離線副本和 HTTP 原件，可能拿到不同版本。
- evidence:
  - 2026-12-10 初稿從內嵌副本顯示時間。更換其中一份文件後，現會清除元資料並標記核驗失敗。
- check: `tests/issuance-verification-page.test.ts` 比對同編號同版本但實際內容不同的簽發件。
- promoted_to: null

### LE-006 客戶交付以同一受評主體貫穿互動版與正式報告
- key: client-subject-before-case
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-11]
- rule: 每次交付一個主體的兩份文件，互動版及 PDF 共用結論、範圍、編號和證據。
- cause: 把內部案例庫的預設交易與單筆摘要直接帶進客戶交付。
- evidence:
  - 2026-12-11 客戶無法從獨立退款樣例辨識報告受評主體。
- check: 清點交付檔案，離線核對兩版主體、判定、四類行為及逐筆證據。
- promoted_to: null

### LE-007 公開鏈上行為報告須以可核實的地址活動作為主結論
- key: public-activity-report-scope
- area: dev
- status: promotion_pending
- seen: 2
- seen_on: [2026-12-11, 2026-12-14]
- rule: 以地址的四類可核實行為及證據範圍為主，涵蓋 Agent 使用的地址。收付對賬只作示例。
- cause: 將可選的委託執行評級設為每份公開報告的顯著欄位。
- evidence:
  - 2026-12-11 單地址樣本已核實收付，但待評級和補件說明使公開報告看似尚未完成。
  - 2026-12-14 黑客松演示偏向比較 Excel，未突出 Agent 地址的行為評估及跨應用核驗。
- check: 客戶交付測試核對摘要與觀察數據，並排除未啟用的評級欄位。P12 的 tests/assessment.test.mjs 與 tests/assessment-ui.test.mjs 另核對主動分母、共享地址及無證明時的範圍。
- promoted_to: null

### LE-008 分清查不到地址與沒有付款
- key: nested-payments-coverage
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-13]
- rule: 批次核對必須分別計交易、消息與付款輸出，未支援的付款結構標為未覆蓋。
- cause: 頂層字段匹配看不到 MsgMultiSend 的 inputs 和 outputs 中的地址。
- evidence:
  - 2026-12-13 ME Hub 區塊 14268260 的一條批量消息含 300 個付款輸出。以付款地址查詢該塊時零命中。
- check: 與區塊 13750341 的多條 MsgSend 對照，逐筆檢查付款輸出和入帳事件。
- promoted_to: null

### LE-009 舊版消息解碼失敗不能吞掉同頁的可讀交易
- key: historical-index-decode
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-14]
- rule: 歷史索引整頁遇到舊版解碼錯誤時逐項重讀，保留未解碼位置並標示部分結果。
- cause: 節點無法解析某個舊消息類型時會拒絕整頁交易。
- evidence:
  - 2026-12-14 以區塊 16477022 的質押案例反查，十筆一頁的發起人索引失敗，單筆第一頁回傳總數 39。
- check: 在兩筆有效交易中間插入不可解碼記錄，確認前後兩筆均保留且缺口可查。
- promoted_to: null

### LE-010 動態採集與重播應用相同的凍結格式
- key: freeze-optional-date
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-14]
- rule: 首次核驗前先以實際簽署的 JSON 形狀固定可選欄位。
- cause: 未指定日期的採集物件有 undefined，序列化後該鍵不存在。
- evidence:
  - 2026-12-14 主網 14268260 的檔案重播通過，直接產出時誤判範圍差異。
- check: 同一證據以記憶體與 JSON 重讀兩種方式生成，覆蓋應相同，修改有效高度應被拒絕。
- promoted_to: null

### LE-011 執行等級與資料覆蓋分列
- key: grade-coverage-separation
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-15]
- rule: 可評級樣本直接列出分數與等級，缺口另列。
- cause: 原展示把覆蓋狀態混入分檔結果。
- evidence:
  - 2026-12-15 P13 部分覆蓋樣本的等級用語需更正。
- check: HTML、PDF、工作台與復算結果均直接列示等級，保留缺口統計。
- promoted_to: null

### LE-012 客戶報告正文用業務語言，技術診斷收進可展開核驗詳情
- key: customer-report-plain-language
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-15]
- rule: 客戶版 PDF 與 HTML 默認視圖只展示業務結論、評分依據、缺口影響與查驗指引；原始檢索字段、節點地址、規則版本串、64 位摘要與原始回執僅放在需主動展開的技術核驗詳情，且非 Agent 報告不顯示 Agent 歸因術語。
- cause: 上一版把 7 行索引查詢字段、節點 IP、分頁診斷和程序類型直接排進客戶 PDF 與默認列表，業務買家難以閱讀。
- evidence:
  - 2026-12-15 P13 機構版客戶閱讀驗收退回，01 與 03 第二頁暴露 message.sender 等檢索欄位且摘要數字關係不直觀。
- check: 檢查四組 PDF 全文與 HTML 默認可見文本不含原始字段、IP、規則版本串、SHA-256 與 64 位哈希；HTML 展開技術核驗詳情後仍保留精確缺口、原始證據與驗簽能力。
- promoted_to: null

### LE-013 客戶摘要以三張數字卡呈現交易概況
- key: customer-report-summary-cards
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-15]
- rule: 首頁先說一句執行結果，沿用機構版三張數字卡。按交易去重，區分主動操作、收款及其他被動參與，批量明細單獨標項數。分數、等級和截止時間各顯示一次，細分類與資料缺口詳情分別放在評估和範圍頁。
- cause: 一段長句重複護照卡與分類細節，提示段又重複評級與覆蓋範圍。
- evidence:
  - 2026-12-15 P13 客戶閱讀版摘要驗收退回，用戶選擇原版三卡呈現 19 筆交易、16 筆主動操作和 3 筆收款。
- check: 對照 HTML 與 PDF 第一頁，確認三卡統計、分數和範圍，核對明細與原證據。
- promoted_to: null

### LE-014 按交易所在区块查实际授权合约和结果
- key: agent-registry-at-event
- area: research
- status: candidate
- seen: 1
- seen_on: [2026-12-18]
- rule: 从目标合约在交易时使用的授权来源回查，分开记录发起动作、有效权限与业务事件。
- cause: 套用当前平台注册表会与旧金库的实际地址不符，方法名也可能与最终执行结果不同。
- evidence:
  - 2026-12-18 历史金库返回另一授权表 [S-0057] [S-0058] [S-0061]。Rillo 的标记违约请求触发自动还款 [S-0060]。
- check: 对账签名人、转发人、目标合约、实际授权表、事件及其顺序。历史状态不可用时保留未核实。
- promoted_to: null

### LE-015 放行比例不能用于评价策略正确性或 Agent 决策
- key: policy-outcome-vs-agent
- area: research
- status: candidate
- seen: 1
- seen_on: [2026-12-18]
- rule: 先固定对象、可归因操作、观察范围和独立于回执的规则预期，再判断是否正确。没有预期的记录只报告事实。
- cause: 将正确拒绝与误拒混入同一个未付款计数，导致全部放行反而得到最高值。
- evidence:
  - 2026-12-18 ME Guardian 的正常付款、改址拒付和撤权拒付均符合三个指定测试场景的预期。Rillo 冻结拒借也符合演示设计。[S-0057] [S-0066] [S-0054]
- 2026-12-18 已在 P17 使用独立的场景匹配、地址分母及版本复算。回归入口为 `tests/protocol-behavior.test.mjs`。[S-0066] [S-0057] [S-0054]
- check: 用同一组期望对照按规则处理、全部放行和全部拒绝，分别检查误放和误拒。另测未知预期、延迟提交和缺少 Agent 见证。
- promoted_to: null

### LE-016 同额到账可能对应不同订单
- key: payment-order-attribution
- area: research
- status: candidate
- seen: 1
- seen_on: [2026-12-18]
- rule: 入账前分别核对唯一的资金流和订单绑定，凭收付双方及金额无法唯一归单时转入待认领。
- cause: 回执能证明转账结果，缺少有效订单引用就无法判断具体购买意图。
- evidence:
  - 2026-12-18 在同一份主网快照中，T15 和 T16 的付款方、收款方及金额完全相同，交易哈希各异。样本只用于复查归单条件。[S-0038]
- check: 对两个同额订单交换到账顺序，再重放同一输出，要求无引用不自动归单，同一输出不可核销两次。
- promoted_to: null

### LE-017 外部技能的稀疏检出与项目文档隔离
- key: isolate-upstream-checkout
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-19]
- rule: 更新 pstack 前先将比对用的上游检出放在项目树外，仓库中只保留版本指针、已选技能和许可证。
- cause: 本地链接检查会扫描忽略目录里的 Markdown，稀疏检出的上游首页引用了未下载的其他插件。
- evidence:
  - 2026-12-19 总验收的 knowledge.log 指向本轮比对副本中的第三方 README 链接。
- check: 在项目外比对上游，运行 `python3 scripts/kb_lint.py`，不应出现上游检出路径。
- promoted_to: null

### LE-018 按付款授权找回交易须限制区块窗口
- key: x402-recovery-log-window
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-19]
- rule: 逐页检索授权事件，游标仅越过已最终确认且成功查完的区块。节点查询失败时保留待核。
- cause: 测试服务按交易号回查正常，模拟掉线未覆盖公网节点对事件查询跨度的限制。
- evidence:
  - 2026-12-19 Base Sepolia 实付后只保留授权标识回查。公共节点对 500 块窗口返回 HTTP 413，错误信息给出 200 块上限。
  - 同次复验从付款前 135 块开始，每页 128 块，第二页命中原交易。回归见 `tests/commerce-proof.test.mjs`。
- check: 从原区块之前分段查到同一笔交易及转账序号，确认无新支付。自动化用例限制窗口并覆盖已最终确认的空页。
- promoted_to: null

### LE-019 更正件沿用原观察范围与采购权益
- key: edition-vs-observation
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-19]
- rule: 用观察范围区分收费与更正，按同一机构、案件和已购范围合并在途采购。所有恢复入口使用相同的已见状态记录。
- cause: 同一截止高度可包含不同付款请求，同一观察期的更正件具有不同文件摘要。单看高度或摘要都会错误划分范围。
- evidence:
  - 2026-12-19 独立复核发现删减 Guardian 请求、待结算时换版、恢复原单未校验历史序号三个漏测路径。工作台还需分别标注原件有效期与查询时效。
- check: 使用 `tests/lifecycle.test.mjs` 与 `tests/commerce-db.test.mjs` 核实请求集合、待结算跨更正防重复、重启后拒绝回退。原件和更正件需按摘要分别签收。
- promoted_to: null

### LE-020 检查进度与报告截止高度分开
- key: separate-monitor-cursor
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-19]
- rule: 先验检查点，再推进扫描。无新行为只更新进度。撤权可独立触发通知。
- cause: ME Guardian 最后一个付款请求与后续已查完的空窗口高度不同。按报告高度反复开始会停在同一窗口，仅跟踪付款会遗漏单独撤权。
- evidence:
  - 2026-12-19 监测回归分别重放空窗口、单独撤权、更新提交前中断与过期接管。
- check: 运行 `npm run verify:monitor` 并核实原单只记一笔账，通知和版次一同恢复。
- promoted_to: null

### LE-021 金库决定必须同时出现在索引与交易回执中
- key: decision-receipt-parity
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-19]
- rule: 在更新游标前按区块、交易、日志位置和事件内容逐项对照，缺项时重试。
- cause: 独立复核发现签名请求的交易哈希存在时，事件可能尚未出现在回执中。仅按哈希去重会把待核长期保留。
- evidence:
  - 2026-12-19 离线复现 Guardian 拒绝日志存在而回执缺失事件的情况。
- check: `npm run verify:monitor` 同时检查空回执、内容变化、历史回查与下一轮恢复。
- promoted_to: null

### LE-022 备用入口必须重新核对网络
- key: standby-network-checkpoint
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 切换入口时核对链号、已记录高度与区块哈希，整批重读。出现冲突时停下核实。
- cause: 曾作为测试网候选的旧 Hub 接口返回 me-chain，实际目标为 mechain_400-1。
- evidence:
  - 2026-12-20 排除旧入口。只读演练在高度 5934400 交叉核对区块，逐项比较交易索引。
- check: `npm run verify:soak` 核对传输故障可重试，身份和检查点异常不可切换。
- promoted_to: null

### LE-023 提交版按读者语言检查完整阅读路径
- key: report-language-coverage
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 使用简短的报告标题和业务用语。提交前打开各页签、交易详情与 PDF 验证结果，检查语言与评分图例一致。
- cause: 把内部流程名和每次计算的代入式带到了客户阅读层。
- evidence:
  - 2026-12-20 用户反馈要求缩短 ME Guardian 标题、精简交易详情并提供全英文提交版。
- check: 按 english-reports.md 验证签发样本、界面、等级边界与历史签名。
- promoted_to: null

### LE-024 评分卡只显示彩色等级字母
- key: grade-letter-only
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 有等级时，左侧显示单个彩色字母，右侧显示百分制分数并加百分号，下方保留类别和权重。无等级时保留原因。
- cause: 用完整说明作为徽标正文，重复标注等级。
- evidence:
  - 2026-12-20 用户要求将 Rillo 评分卡的 Grade B 简化为彩色 B。
  - 2026-12-20 用户选定左侧 B、右侧 88.2% 的排版，去掉可见的 Activity score。
- check: 检查中英文 HTML、PDF 和工作台的左右对齐、颜色、百分比与权重说明。
- promoted_to: null

### LE-025 把机构所选范围固定在原单
- key: institutional-search-binding
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 搜索结果按机构与采购授权隔离。报价固定数据来源、观察对象、截止高度和文件摘要。已付款重试只取原单。
- cause: 旧版按机构和协议读取共享目录，多笔地址查询不能共用这个位置。检查工作台还发现切换输入会丢弃旧响应却没有恢复按钮。
- evidence:
  - 2026-12-20 P33 对照 orders.mjs、原有收款端与英文工作台，复测交叉查询、同单恢复与切换输入。
- check: npm run verify:checkout 与 npm run verify:portal，另核对测试网读取和结算来源。
- promoted_to: null

### LE-026 跨页读取也需要确认授权上下文
- key: commerce-board-scope
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 工作台分页、重新加载与操作都绑定当前授权，切换身份后先清理旧订单和下载链接。翻页后仍需按当前所选订单核对交付状态。输入变化只取消对应查询和报价的页面更新。
- cause: 只在首页比较机构与角色，其他标签页切换会话后，下一页可能沿用旧列表。
- evidence:
  - 2026-12-20 英文工作台 loadMoreOrders 首版直接追加返回的页面，未比较授权。取件刷新只读第一页。旧报价响应还可能覆盖新范围的表单。
- check: npm run verify:portal 检查跨角色翻页、原单切换和下载状态。
- promoted_to: null

### LE-027 在交付镜像的运行用户下生成演示样本
- key: harbor-container-read
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 构建时用运行账户读取公开测试样本并实际打印两对文件，确保用户可读且工作目录可写。
- cause: 本机导出的快照保留文件权限，容器复制后默认属主与运行账户不同。
- evidence:
  - 2026-12-20 HARBOR 在构建时捕获样本读取失败。只调整镜像中公开源码与样本的读权限。
- check: docker build -f deploy/harbor/Dockerfile .
- promoted_to: null

### LE-028 托管演示只配置公开地址
- key: public-demo-bootstrap
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 部署输入只传公开角色地址。机构签名端本地保存，以短时、限域、一次性签名建立演示会话。
- cause: 预设买方长期凭据摘要仍要跨越托管边界，首个部署计划被审批拦下。
- evidence:
  - 2026-12-20 HARBOR 部署计划改为仅使用公开地址和平台生成的签发设置。
- check: 检查部署计划、短时签名的域与有效期，重放不得建立第二个会话。
- promoted_to: null

### LE-029 录屏逐段比对帧数与字幕时长
- key: demo-video-clip-duration
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 统一录屏片段的帧率与像素格式，并检查每段编码后的帧数是否符合解说时间轴。
- cause: 混合来源录屏在转换与补帧后，个别片段提前结束，合并时画面会领先旁白。
- evidence:
  - 2026-12-20 HARBOR 英文成片逐段核对，合计 5,385 帧，24 fps。
- check: 逐段核对，再解码成片检查首尾、字幕和音轨。
- promoted_to: null

### LE-030 按二进制存放交付媒体
- key: delivery-binary-attributes
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 在交付目录标明 PDF 和 MP4 为二进制，保持原始字节。
- cause: 使用 ASCII85 编码的 PDF 被当作文本，交叉引用表的定长空格被标记为行尾空白。
- evidence:
  - 2026-12-20 HARBOR 公开版 PDF 的文本差异检查误报。
- check: git check-attr diff text 与 git diff --check，并逐字节比对打包源文件。
- promoted_to: null

### LE-031 验证云端实际执行结果
- key: worker-cron-runtime
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 在 Worker 禁止自动重定向，显式要求 204。部署后同时查看执行日志、签名状态和检查高度。
- cause: 本机 fetch 接受 error 模式，当前 Worker 兼容日期下该参数导致调度在请求发出前退出。
- evidence:
  - 2026-12-20 改用 manual 并拒绝非 204 后，云端首轮完成，机构订单和公开 Rillo 均到达 5949079。
- check: 重复分钟只执行一次，落后时按窗口提交，检查高度持续前进。
- promoted_to: null

### LE-032 自定义测试资产与到账条件
- key: x402-test-asset-pin
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 在请求报价前固定网络、合约、币种与最大付款额。公共模拟、临时链结算及公开实付分别记录。
- cause: x402 SDK 对未知测试资产要求显式的花费限制。只有网络标识不足以证明节点已收录交易。
- evidence:
  - 2026-12-20 本机链和 ME 测试网均可返回 400。实测 SDK 通过 RPTEST 限额授权并在 ME RPC 模拟执行。
- check: npm run verify:me-payment，加上 [P35 实付检查](../../.agents/skills/verify-spec2ship/features/me-x402.md)。
- promoted_to: null

### LE-033 换链窗口与签名前中断
- key: hosted-currency-cutover
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 在数据库同一事务内阻止旧网络新增订单，核对未结订单，再切换报价。付款签名成功后才独占提交资格。
- cause: 旧实例在滚动部署时仍能写订单。过早占用提交标记会让签名前中断的订单无法继续。
- evidence:
  - 2026-12-20 独立预审指出签名前失败后重试遇到 EEXIST，旧网络写入也缺少持久限制。
- check: [跨网络结算回归](../../tests/commerce-hosted-me.test.mjs) 覆盖旧报价、并发提交、签名中断和原件取回。
- promoted_to: null

### LE-034 演示与收据引用同一订单
- key: submission-order-evidence
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-20]
- rule: 以一笔已签收订单为准，逐段核对截图、讲解、公开凭据和下载链接。旧订单另行归档。
- cause: 测试网结算切换后，材料入口仍指向上次录像。只改网络名称会让评委看到另一笔交易。
- evidence:
  - 2026-12-20 事实。对照[本次订单](../../submission/hosted-me.json)与[历史订单](../../submission/testnet.json)，两者的查询主体相同，付款网络、查询高度和订单号不同。
- check: [演示材料验收](../../.agents/skills/verify-spec2ship/features/address-checkout.md)包括订单、版本、取件和公开范围检查。
- promoted_to: null

### LE-035 历史判断和当前有效性分开验证
- key: registry-current-versus-history
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-21]
- rule: 固定合约、主体、版本和摘要，在同一个区块读取并验证当前状态。撤销时分数为空。查询失败保留历史并单列读取错误。
- cause: 历史事件可永久查到。单看达到门槛的旧事件会遗漏后来发生的撤销。
- evidence:
  - 2026-12-21 事实 [S-0081] [S-0082] [S-0083]。[公开回执](../../web/registry-evidence.json) 显示区块 5959735 达到门槛，5959737 撤销，5959739 已不可用。
- check: [P37](../../.agents/skills/verify-spec2ship/features/score-registry.md) 涵盖本地链、公开交易和读取失败。
- promoted_to: null

### LE-036 发布确认和当前可用性分别判断
- key: feed-reconcile-revocation
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-21]
- rule: 对实际成功的发布记录版本。若同区块已有撤权，返回不可用并推进队列。历史补读与个人授权分开验收。
- cause: 要求发布成功且区块末尾仍有效，会让同区块撤权的交易无法结束确认。
- evidence:
  - 2026-12-21 事实 [S-0084]。区块 5792425 的真实还款用作独立报告补读。[本地测试](../../tests/feed-chain.test.mjs) 另行验证同区块撤权。
- check: [P39](../../.agents/skills/verify-spec2ship/features/feed-monitor.md) 与 [P40](../../.agents/skills/verify-spec2ship/features/feed-check.md)。
- promoted_to: null

### LE-037 机构委托、演示范围与最新授权分别判断
- key: assessment-confirmed-and-live
- area: dev
- status: candidate
- seen: 1
- seen_on: [2026-12-21]
- rule: 机构委托只授予有限的购买权。首次演示只接受已选的公开样本。显示决定及私有取件前检查最新链上授权，保留已完成退款状态。
- cause: 只查确认区块会在刚撤销时继续显示有效结果。只查机构授权会遗漏被评地址范围。
- evidence:
  - 2026-12-21 事实。用 [S-0084] 所在的公开样本做[本地回归](../../tests/assessment-oracle.test.mjs)，覆盖错误目标、确认后撤权、取消订阅和退款。
- check: [P41](../../.agents/skills/verify-spec2ship/features/institution-mandate.md) 与 [P43](../../.agents/skills/verify-spec2ship/features/private-assessment.md)。
- promoted_to: null
