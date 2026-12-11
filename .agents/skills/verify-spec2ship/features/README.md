# Spec2Ship 功能地圖

從 repo 根目錄執行。第一輪以 CLI 重播固定的 ME Hub 測試網案例及合成任務，兩類資料各自查詢。每頁最後的 Gotchas 是驗收時要主動嘗試的反例。

| 使用者意圖 | 可執行功能與預期結果 |
|---|---|
| P1 查 B 的行為 | [按地址或 ME ID 查詢](passport-lookup.md) · 地址依執行角色篩選，身份依交易當時有效的綁定歸集 |
| P2 理解評級依據 | [核對委託執行](transfer-review.md) · 對照授權、實際到账與任務約定，區分按期完成、可歸責失敗與待核 |
| F7 查閱之前的機構報告 | [機構盡調樣板](institution-sample.md) · 保留原有借貸案例入口 |

下一輪的接入、評級和更新條件見[架構與迭代](../../../../docs/passport-architecture.md)。舊版額度演示屬於機構信貸方向的歷史規劃。

[P3 · EVM 报告存证](evm-anchor.md) — 运行一笔本地委托付款，核对收款、报告版本和链上摘要。

[P4 · 机构付款执行方审查](institution-review-web.md) — 五个主网地址的查询、角色归因、逐笔依据和报告导出。

[P5 · 主体查询](subject-directory.md) — 600 块地址报告、测试网绑定、合成案例与其他主体的证据缺口。

[P6 · 本機開發工作流](development-workflow.md) — 同一輪的 Grok Bot 研究、Codex 變更和 Antigravity 獨立驗收可在不同程序間接續。

[P7 · 客户交付与验签](customer-release.md) — 用客户的浏览、采集、下载和复核路径验收机构试点。
