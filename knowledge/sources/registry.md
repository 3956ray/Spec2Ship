# 調研來源登記

規則見 [README.md](README.md)。ID 永不重用。

| ID | 標題 | URL | 類型 | 可信度 | 發布日 | 存取日 | 用於 | 備註 |
|---|---|---|---|---|---|---|---|---|
| S-0001 | Karpathy — LLM Wiki（idea file） | https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f | 一手 | A | 2026-04 | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0003-knowledge-base-markdown-wiki.md | index.md 在 ~100 來源、數百頁規模夠用；建議規模大時用 qmd |
| S-0002 | tobi/qmd — 本機 Markdown 混合檢索 | https://github.com/tobi/qmd | 一手 | A | — | 2026-11-30 | decisions/ADR-0003-knowledge-base-markdown-wiki.md | BM25 + 向量 + LLM 重排，CLI + MCP |
| S-0003 | OpenAI Codex — Custom instructions with AGENTS.md | https://developers.openai.com/codex/guides/agents-md | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | 從 repo 根目錄往下串接 AGENTS.md，預設上限 32 KiB |
| S-0004 | OpenAI Codex — Skills | https://developers.openai.com/codex/skills | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | repo 技能位置 `.agents/skills` |
| S-0005 | Google Antigravity — Skills | https://antigravity.google/docs/skills | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | 預設 `.agents/skills`，相容舊的 `.agent/skills` |
| S-0006 | Google Antigravity — Rules | https://antigravity.google/docs/rules | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | 讀 `AGENTS.md` / `GEMINI.md` / `.agents/rules/*.md` |
| S-0007 | agents.md — AGENTS.md 開放格式 | https://agents.md | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md | |
| S-0008 | pstack（Lauren Tan，cursor/plugins） | https://github.com/cursor/plugins/tree/main/pstack | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | MIT；create/maintain-verification-skill、correct、reflect |
| S-0009 | Google — Elephant-Goldfish Model | https://github.com/google/elephant-goldfish-model | 一手 | A | 2026-11-07 | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | 深上下文寫規格，零上下文子代理壓力測試 |
| S-0010 | ZShipZuck —「地圖 + 錯題本」 | https://x.com/ZShipZuck/status/2125142243942219990 | 社群 | C | 2026-11-24 | 2026-11-30 | research/collaboration-patterns.md, lessons/LESSONS.md | 3 個不同日期才晉升；永久規範上限 60 條；高風險需人批准 |
| S-0011 | 宝玉 — 目標 → 驗收 → 改進；lessons.md | https://x.com/dotey/status/2123667995570413718 | 社群 | B | 2026-11-20 | 2026-11-30 | research/collaboration-patterns.md | 最佳實踐做成 Skill；定期重構後重跑測試 |
| S-0012 | Chase Lu — 跨 Agent 共享記憶（Hot/Warm/Cold） | https://x.com/ChaseLuBuildLab/status/2126730356422488150 | 社群 | C | 2026-11-28 | 2026-11-30 | research/collaboration-patterns.md | 一個 AGENTS.md 給 Codex/Antigravity/Cursor 共用 |
| S-0013 | Ivo Kohler — Google 條款與自動觸發 Antigravity | https://x.com/IvoKohler9/status/2122386718116794787 | 社群 | D | 2026-11-16 | 2026-11-30 | research/collaboration-patterns.md, decisions/ADR-0004-tool-roles-and-handoff.md | 未查到 Google 原文，僅作風險線索 |
| S-0014 | Michael Nygard — Documenting Architecture Decisions | https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions | 一手 | A | 2011-11-15 | 2026-11-30 | decisions/README.md | ADR 原始格式 |
| S-0015 | adr.github.io — ADR 社群資源 | https://adr.github.io | 二手 | B | — | 2026-11-30 | decisions/README.md | |
| S-0016 | Keep a Changelog 1.1.0 | https://keepachangelog.com/en/1.1.0/ | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md | |
| S-0017 | kfchou/wiki-skills | https://github.com/kfchou/wiki-skills | 一手 | B | — | 2026-11-30 | research/collaboration-patterns.md | ingest/query/lint 技能 + pre-commit 擋壞連結與缺 frontmatter |
| S-0018 | GitHub Docs — About code owners | https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners | 一手 | A | — | 2026-11-30 | research/collaboration-patterns.md | |
| S-0019 | Clearpool — Credit risk scoring（Credora 分潤 15%） | https://docs.clearpool.finance/clearpool/how-it-works/credit-vaults/credit-risk-scoring | 一手 | A | — | 2026-12-10 | decisions/ADR-0001-positioning-risk-input-not-lender.md, research/lending-risk-methods.md | 外部借款人評級與借款能力評估 |
| S-0020 | Maple — syrupUSDT 透明度頁 | https://maple.finance/transparency/products/syrupusdt | 一手 | A | — | 2026-11-30 | decisions/ADR-0001-positioning-risk-input-not-lender.md | 2026-11-30：池抵押率 127.2%；數字會變，引用時寫存取日 |
| S-0021 | ME Network 開發者部落格 | https://www.mec.me/en-US/developer-blog | 一手 | B | 2026-09-02 | 2026-11-30 | decisions/ADR-0002-differentiation-wording.md | 測試網 V2.0.17：驗證 ME ID 地址及衍生子帳戶地址私鑰；未找到介面文件 |
| S-0022 | Aave — Health Factor & Liquidations | https://aave.com/help/borrowing/liquidations | 一手 | A | — | 2026-12-10 | research/lending-risk-methods.md | 抵押品清算門檻的價值加權與部位健康因子 |
| S-0023 | Morpho Blue — Morpho.sol | https://github.com/morpho-org/morpho-blue/blob/main/src/Morpho.sol | 一手 | A | — | 2026-12-10 | research/lending-risk-methods.md | _isHealthy 對債務與市場 LLTV 上限的比較 |
| S-0024 | Galaxy Research — The State of Crypto Leverage, Q2 2026 | https://www.galaxy.com/insights/research/crypto-leverage-report-q2-2026-defi-lending-decline-futures-open-interest | 一手 | B | 2026-08-17 | 2026-12-10 | research/lending-risk-methods.md | 作者統計 8 月 7 日 Aave V3 Core 存量部位 |
| S-0025 | Credora — Trading Firms Model | https://www.credora.network/docs/methodologies/issuer-and-structured-products/trading_firms/ | 一手 | A | — | 2026-12-10 | research/lending-risk-methods.md | 機構財務、業務兩軸及個別授信調整 |
| S-0026 | Credora — DeFi risk rating methodology | https://www.credora.network/methodology/ | 一手 | A | — | 2026-12-10 | research/lending-risk-methods.md | 等級尺度、年度 PD 或 PSL 的適用對象 |
| S-0027 | Maple — Borrower Introduction | https://docs.maple.finance/maple-for-borrowers/introduction | 一手 | A | — | 2026-12-10 | research/lending-risk-methods.md | 機構身分、信用審查與貸款條款 |
| S-0028 | Maple — Navigating Volatility | https://maple.finance/insights/navigating-volatility-maples-performance-during-cryptos-largest-liquidation-event | 一手 | B | 2025-02-07 | 2026-12-10 | research/lending-risk-methods.md | 2025-02-06 歷史跨池平均抵押率，加權口徑未列 |
| S-0029 | Galaxy Research — The State of Crypto Leverage, Q3 2026 | https://www.galaxy.com/insights/research/crypto-leverage-report-q3-2026-defi-cefi-aave-dat-debt-futures-open-interest | 一手 | B | 2026-12-10 | 2026-12-10 | research/lending-risk-methods.md | 11 月 16 日 Aave V3 Core 快照，借款模式、債務加權 LTV 及 HF 各有分母 |
| S-0030 | Meta Earth — ME ID | https://www.mec.me/en-US/me-id | 一手 | A | — | 2026-12-10 | research/subject-and-position-evidence.md | 個人身份及 KYC |
| S-0031 | Meta Earth — JS SDK | https://docs.mec.me/docs/development-guides/developer-guide/js-sdk/ | 一手 | A | — | 2026-12-18 | research/subject-and-position-evidence.md, research/agent-pay.md | 正反向綁定、bank、質押與合約查詢 |
| S-0032 | Aave V3 — Pool | https://aave.com/docs/aave-v3/smart-contracts/pool | 一手 | A | — | 2026-12-10 | research/subject-and-position-evidence.md | 具名協議的抵押與負債狀態 |
| S-0033 | Ethereum — JSON-RPC | https://ethereum.org/developers/docs/apis/json-rpc/ | 一手 | A | — | 2026-12-10 | research/subject-and-position-evidence.md | 指定區塊的狀態讀取與 logs |
| S-0034 | EIP-712 — Typed structured data | https://eips.ethereum.org/EIPS/eip-712 | 一手 | A | — | 2026-12-18 | research/subject-and-position-evidence.md, research/agent-pay.md | 結構化簽發與域分隔 |
| S-0035 | ERC-1271 — Contract signatures | https://eips.ethereum.org/EIPS/eip-1271 | 一手 | A | — | 2026-12-18 | research/subject-and-position-evidence.md, research/agent-pay.md | 合約型簽發者的簽名驗證 |
| S-0036 | ERC-5192 — Minimal Soulbound NFTs | https://eips.ethereum.org/EIPS/eip-5192 | 一手 | A | — | 2026-12-18 | research/subject-and-position-evidence.md, research/agent-pay.md | 錢包可發現的鎖定介面 |
| S-0037 | ERC-8498 — Namespaced State Transitions for SBTs | https://eips.ethereum.org/EIPS/eip-8498 | 一手 | A | — | 2026-12-18 | research/subject-and-position-evidence.md, research/agent-pay.md | 具版本與策略的狀態轉移，草案 |
| S-0038 | ME Hub 付款地址窗口逐笔证据 | https://github.com/3956ray/Spec2Ship/blob/c043b5f1af5242586c0e25eb2df205895c959380/web/resources/release/evidence/window-pay.json | 一手 | A | — | 2026-12-18 | research/address-evidence-review.md, research/agent-pay.md, lessons/LESSONS.md | 本地核对固定快照的消息、成功码与收付事件，按完整对手地址归组 |
| S-0039 | 客户报告数据生成规则 | https://github.com/3956ray/Spec2Ship/blob/c043b5f1af5242586c0e25eb2df205895c959380/scripts/client-report/model.mjs | 一手 | A | — | 2026-12-12 | research/address-evidence-review.md | 记录编号、方向、分类与委托评估范围 |
| S-0040 | Meta Earth Bug Bounty Phase 1 结项公告 | https://www.mec.me/en-US/govern-announcement/meta-earth-bug-bounty-phase-1-successfully-concluded | 一手 | A | 2026-07-08 | 2026-12-14 | research/bounty-payment-evidence.md | 计划发放期与收款要求 |
| S-0041 | ME Hub Monthly Rewards 单发消息组 | https://explorer.mec.me/en-US/transactions/20BEA6F782A966427F4095AA4D42CC4FB58A666C7ED92DB1708DEFC09C0747AD?netType=hub | 一手 | A | 2026-07-03 | 2026-12-13 | research/bounty-payment-evidence.md | 按哈希从单个节点读取，Explorer 仅作定位 |
| S-0042 | ME Hub Monthly Rewards 多发消息 | https://explorer.mec.me/en-US/transactions/B3B3FDAD27034AA9B81A8772522CD1CB03F1DDE680FCB5C30C24499E4E24A3EE?netType=hub | 一手 | A | 2026-08-01 | 2026-12-13 | research/bounty-payment-evidence.md | 按哈希从单个节点读取，Explorer 仅作定位 |
| S-0043 | 区间采集器消息匹配规则 | https://github.com/3956ray/Spec2Ship/blob/c043b5f1af5242586c0e25eb2df205895c959380/src/passport/window-activity.mjs | 一手 | A | — | 2026-12-13 | research/bounty-payment-evidence.md | 本地源码核对 |
| S-0044 | Meta Earth HARBOR | https://www.mec.me/zh-TW/hackathon/harbor | 一手 | A | — | 2026-12-14 | research/passport-v2.md | 赛道公开描述 |
| S-0045 | Meta Earth Grants | https://www.mec.me/en-US/me-grants | 一手 | A | — | 2026-12-14 | research/passport-v2.md | 里程碑与款项申请 |
| S-0046 | ME Hub 取回定期质押 12259818 | https://explorer.mec.me/en-US/transactions/91B7CBB83892571AB5A3BEC08D5C70106DF8150EC11E0A3F61162D62988A11BE?netType=hub | 一手 | B | — | 2026-12-14 | research/passport-v2.md | 单节点字节与事件复查，链接仅定位 |
| S-0047 | ME Hub 委托质押 15769088 | https://explorer.mec.me/en-US/transactions/3D1C88655512887DF8C8C5FC0271C9C45D61E5CC89B30D9563A9EA5833768226?netType=hub | 一手 | B | — | 2026-12-14 | research/passport-v2.md | 单节点字节与事件复查，链接仅定位 |
| S-0048 | 3Jane Manifesto | https://docs.3jane.xyz/ | 一手 | A | — | 2026-12-14 | research/agent-address.md | 直接信用产品的资产证据范围 |
| S-0049 | Cred Protocol Get Credit Score | https://docs.credprotocol.com/api-reference/score/get-score | 一手 | A | — | 2026-12-14 | research/agent-address.md | 模型版本、事件覆盖与临时状态 |
| S-0050 | 官方 JS SDK 网络与账户 | https://github.com/openmetaearth/meta-earth-js-sdk/blob/29e674d4e865a75817b168d5fae9a3c4ca22879d/README.md | 一手 | A | — | 2026-12-18 | research/agent-address.md | 链号和 HTTPS 地址 |
| S-0051 | ERC-8004 Trustless Agents | https://eips.ethereum.org/EIPS/eip-8004 | 一手 | A | — | 2026-12-18 | research/agent-address.md, research/agent-pay.md | 草案与收款钱包语义 |
| S-0052 | ERC-8004 部署清单 | https://github.com/erc-8004/erc-8004-contracts/blob/b9e466c250744a7e06b13dff9d3c2844ed64f825/README.md | 一手 | A | — | 2026-12-18 | research/agent-address.md | 仅限团队公开清单 |
| S-0053 | Rillo 授权流程 | https://github.com/UEddy/Rillo/blob/8ac2eaef044442dbf658f642ff7c90ecc4ff3533/demo/runs/me170zs9ujpen38ht74f3f2rwh8d9ssz2gzw88xzwl46rjkq6438ejqnn92cu.md | 一手 | A | — | 2026-12-18 | research/agent-address.md | 测试网授予、接受、使用、撤销 |
| S-0054 | Rillo 冻结演示 | https://github.com/UEddy/Rillo/blob/8ac2eaef044442dbf658f642ff7c90ecc4ff3533/demo/runs/me170zs9ujpen38ht74f3f2rwh8d9ssz2gzw88xzwl46rjkq6438ejqnn92cu.freeze.md | 一手 | A | — | 2026-12-18 | research/agent-address.md | 测试网地址角色与预期拒绝 |
| S-0055 | Rillo 独立运行记录 | https://github.com/UEddy/Rillo/blob/8ac2eaef044442dbf658f642ff7c90ecc4ff3533/demo/runs/me170zs9ujpen38ht74f3f2rwh8d9ssz2gzw88xzwl46rjkq6438ejqnn92cu.agents.md | 一手 | A | — | 2026-12-18 | research/agent-address.md | 规则和调度说明 |
| S-0056 | Rillo 定时任务 | https://github.com/UEddy/Rillo/actions/runs/48872748531 | 一手 | A | — | 2026-12-18 | research/agent-address.md | 任务时间，不构成签名证明 |
| S-0057 | Guardian 演示清单 | https://github.com/Abbas-Dev-786/ME-guardian/blob/95f31b1b1e7b77dc0271c8e4d1c062541caa44a9/evidence/acceptance/DEMO-01.json | 一手 | A | — | 2026-12-18 | research/agent-address.md | 三个场景与哈希 |
| S-0058 | GuardianVault | https://github.com/Abbas-Dev-786/ME-guardian/blob/95f31b1b1e7b77dc0271c8e4d1c062541caa44a9/contracts/src/GuardianVault.sol | 一手 | A | — | 2026-12-18 | research/agent-address.md | 验签与执行事件 |
| S-0059 | Guardian PolicyChecks | https://github.com/Abbas-Dev-786/ME-guardian/blob/95f31b1b1e7b77dc0271c8e4d1c062541caa44a9/contracts/src/PolicyChecks.sol | 一手 | A | — | 2026-12-18 | research/agent-address.md | 拒绝原因定义 |
| S-0060 | ME Hub 测试网交易回执 | https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/19E0BAEB4324C2EACD7453C873A8660A38664E332C36C584A403644CE3B2BCE2 | 一手 | A | — | 2026-12-18 | research/agent-address.md | 维护调用与实际还款 |
| S-0061 | ME 测试网 EVM 只读接口 | https://beta-hub-8545.explorer-testnet.me | 一手 | A | — | 2026-12-18 | research/agent-address.md | JSON-RPC 按区块核验代码和授权 |
| S-0062 | ME 主网 EVM 只读接口 | https://hub-json-rpc.me-network.me | 一手 | A | — | 2026-12-18 | research/agent-address.md | JSON-RPC 按区块核验代码 |
| S-0063 | ME Hub 公开实现 | https://github.com/openmetaearth/me-hub | 一手 | A | — | 2026-12-18 | research/agent-address.md | 公开实现范围 |
| S-0064 | Rillo 授权事件索引 | https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs?events=wasm.agent%3D%27me15703aqlkxhv93uacfez403hwzpn5y2883aaplt%27&order_by=ORDER_BY_ASC&page=1&limit=100&pagination.limit=100 | 一手 | A | — | 2026-12-18 | research/agent-address.md | 第三方合约字段，仅用于发现候选 |
| S-0065 | Guardian 应用授权登记 | https://github.com/Abbas-Dev-786/ME-guardian/blob/95f31b1b1e7b77dc0271c8e4d1c062541caa44a9/contracts/src/AgentPassportRegistry.sol | 一手 | A | — | 2026-12-18 | research/agent-address.md | 应用层的授权角色 |
| S-0066 | ME Guardian 测试网验收目标 | https://github.com/Abbas-Dev-786/ME-guardian/blob/95f31b1b1e7b77dc0271c8e4d1c062541caa44a9/docs/hackathon-build/prd.md | 一手 | A | — | 2026-12-18 | research/agent-address.md | 付款和拒绝的预期，模型、签名服务、中继与金库的职责 |
| S-0067 | AP2 — Agentic Payment Protocol | https://ap2-protocol.org/ap2/specification/ | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 商品确认与付款授权分开关联 |
| S-0068 | x402 — HTTP 402 | https://docs.x402.org/core-concepts/http-402 | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 挑战、签名和结算响应 |
| S-0069 | Coinbase — How x402 works | https://docs.cdp.coinbase.com/x402/how-it-works | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 验证支付授权和实际结算 |
| S-0070 | Coinbase — CDP Facilitator | https://docs.cdp.coinbase.com/x402/seller/facilitator | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 仅代表该服务商列出的网络与方案 |
| S-0071 | x402 — 测试服务支持列表 | https://www.x402.org/facilitator/supported | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 仅取公开能力列表，不产生支付 |
| S-0072 | x402 — Payment Identifier | https://docs.x402.org/extensions/payment-identifier | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 可选的重试去重机制 |
| S-0073 | x402 — Signed Offers & Receipts | https://docs.x402.org/extensions/offer-receipt | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 签名报价和收据的证据范围 |
| S-0074 | Cred Protocol — Agents and wallet access | https://credprotocol.com/use/agents | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 按次调用、月度方案和标价 |
| S-0075 | Cred Protocol — Try the API | https://credprotocol.com/try | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 公开请求示例、报告和单项查询分别定价 |
| S-0076 | Cred Protocol — 公开评分示例的未付费响应 | https://api.credprotocol.com/api/v2/score/address/vitalik.eth | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 仅核对未付费的 GET 返回及报价字段，未取信用数据 |
| S-0077 | Stripe — Machine payments | https://docs.stripe.com/payments/machine | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 网络、付款方式、退款及商户可用条件 |
| S-0078 | MPP — EVM charge | https://mpp.dev/payment-methods/evm | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 代币授权、结算与业务请求绑定 |
| S-0079 | ERC-5484 — Consensual Soulbound Tokens | https://eips.ethereum.org/EIPS/eip-5484 | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 发行同意、销毁权及元数据限制 |
| S-0080 | AWS — Transactional outbox pattern | https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html | 一手 | A | — | 2026-12-18 | research/agent-pay.md | 账务落库与待处理事件一致，消费端处理重复 |
| S-0081 | ME 测试网 — Publish 后的借贷检查 | https://www.explorer-testnet.me/en-US/transactions/CAAEE86FEACC3742251ADFD65A1F91B794B8E2BEBE447B02D205BDD935E795EF?netType=hub | 一手 | A | 2026-12-21 | 2026-12-21 | lessons/LESSONS.md | 合成评分，参见公开回执中对应的登记交易 |
| S-0082 | ME 测试网 — Update 后的借贷检查 | https://www.explorer-testnet.me/en-US/transactions/3C2C2AC46DCB907CD197C54FAF48E42EEE2EF2A371D7211E7AB8A5D74898286C?netType=hub | 一手 | A | 2026-12-21 | 2026-12-21 | lessons/LESSONS.md | 合成评分，参见公开回执中对应的登记交易 |
| S-0083 | ME 测试网 — Revoke 后的借贷检查 | https://www.explorer-testnet.me/en-US/transactions/1C8F254727296E1310EA48F8D8E08E760AE25514747AADAD5C3F6BB1D62B80DD?netType=hub | 一手 | A | 2026-12-21 | 2026-12-21 | lessons/LESSONS.md | 合成评分，参见公开回执中对应的登记交易 |
| S-0084 | ME Hub 测试网 — Rillo 还款 | https://www.explorer-testnet.me/en-US/transactions/7E61BB4D41EA2DDD37207137E80A3B0995CD06AE8544EFF514B9421D66053911?netType=hub | 一手 | A | 2026-12-11 | 2026-12-21 | lessons/LESSONS.md | 公开历史示范，固定区块 5792425 |
