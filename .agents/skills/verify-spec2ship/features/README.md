# Spec2Ship 功能地圖

格式沿用 pstack create-verification-skill 的 feature map：每個使用者看得到的功能一頁，四個 H2 依序是 `Sub-features`、`How to get to it (user POV)`、`Driving it with <harness>`、`Gotchas`。只寫使用者路徑和可觀察的結果，不寫實作細節。

**目前狀態：規劃中。** 以下功能來自 Demo 流程（查檔案 → 獲得額度 → 表現良好額度提高 → 新開 Agent 額度不變 → 違約後額度凍結）。GPT 實作某功能時，先建立對應頁面再寫碼。

## Baseline preconditions（待填）
- 一個乾淨的鏈環境、一個測試 ME ID、主錢包 + 一個衍生子地址 + 一個 Agent 地址、示範借貸合約。

## 功能（規劃）
| ID | 功能 | 使用者看到的結果 | 頁面 |
|---|---|---|---|
| F1 | 查詢 Risk Passport | 輸入地址或 ME ID，看到等級、依據、建議額度，以及歸在同一人名下的全部地址與 Agent | 待建 `passport-query.md` |
| F2 | 綁定錢包 / Agent 到 ME ID | Agent 註冊後出現在同一份 Passport；未經主錢包簽名的地址無法綁定 | 待建 `identity-binding.md` |
| F3 | 依 Passport 取得額度 | 示範借貸合約按建議額度放款，超額被拒 | 待建 `credit-limit.md` |
| F4 | 表現良好 → 額度提高 | 按時還款後再次查詢，額度提高 | 待建 `limit-increase.md` |
| F5 | 新開 Agent 額度不變 | 同一 ME ID 新增 Agent，總額度不增加 | 待建 `new-agent-no-extra-limit.md` |
| F6 | 違約 → 額度凍結 | 違約後同一 ME ID 下所有地址與 Agent 額度凍結 | 待建 `default-freeze.md` |

[F7 · 機構盡調樣板](institution-sample.md) 可從專案首頁開啟。
