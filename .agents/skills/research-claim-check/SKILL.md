---
name: research-claim-check
description: Use when you are about to state, cite, or write into knowledge/ any factual claim or number about the market, a protocol, a competitor, or ME Network for Spec2Ship — before it goes into a report, pitch, ADR, or research page.
---

# 查證一條論斷

由錯題本 LE-001 晉升（2026-11-30，同類錯誤 4 次：引用了過期或二手的數字）。

## 步驟
1. **找一手來源。** 官方文件、透明度頁、鏈上資料、原始報告。二手文章只當線索，順著它的引用找到原始出處。
2. **打開它，今天。** 確認當前值。數字會變（例：Maple 抵押率）；不能沿用上次的讀數。
3. **辨別口徑。** 存量還是累計？哪個時間點？哪個資產類別（穩定幣抵押與波動資產抵押不能直接比）？
4. **登記。** `knowledge/sources/registry.md` 先搜有沒有；沒有就加一行，可信度 A–D，填存取日。
5. **標信心。** 事實（A/B 級直接支持）／推斷（寫推理）／不確定（寫驗證方法）。
6. **寫進知識庫。** 更新 `research/<topic>.md`；若推翻舊說法，在「矛盾與更正」節記一筆；更新 `index.md`、`log.md`。
7. **跑檢查。** `python3 scripts/kb_lint.py` 必須 exit 0。

## 驗收標準
- 每個數字旁邊有 `[S-xxxx]`，且該來源存取日是本次查證日期。
- 找不到一手來源的論斷標為「不確定」，不寫成事實。

## 失敗範例
> 「Maple 機構貸款最低抵押率 140%」——引自 2025-10 文章。2026-11-30 官網透明度頁顯示 syrupUSDT 池為 127.2%。正確寫法：「Maple syrupUSDT 池抵押率 127.2%（2026-11-30 存取）[S-0020]」。

## 用 Gemini 交叉查證
可以請 Gemini 反向挑錯。它沒有附可打開的來源時，只能寫成「不確定 — Gemini 意見，未即時查證」（LE-003）。金鑰從環境變數讀，絕不寫進任何檔案或輸出。
