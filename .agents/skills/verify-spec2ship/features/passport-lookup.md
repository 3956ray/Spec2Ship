# P1 · 查詢同一筆受托行為

## Sub-features
按執行地址查詢，或按 ME ID 歸集執行當時已綁定的地址。報告顯示來源、截止高度及每筆證據。

## How to get to it (user POV)
在 README 複製 CLI 範例。選擇 testnet 看固定測試網樣本，選擇 demo 切換同一個合成案例的地址和身份視角。

## Driving it with the CLI
執行驗收 skill 的 doctor 和 drive。比較 demo 的 wallet-b 與 id-b：兩邊都能查到 payment-1，綁定前的交易只出現在地址報告；同一身份的另一地址可貢獻不同任務。查詢樣本外的 ID 應返回非零狀態碼。

## Gotchas
成功查到 ID 只證明此資料集認得該 ID。單地址報告也可能包含身份綁定前的任務。
