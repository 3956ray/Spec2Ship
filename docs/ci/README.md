# CI

CI 已啟用（2026-11-30，commit `636ad47`）：[`.github/workflows/kb-lint.yml`](../../.github/workflows/kb-lint.yml) 會在每個 PR 和推送到 `main` 時跑 `python3 scripts/kb_lint.py`。結果看 repo 的 Actions 頁面。

本機也可以先跑一次：

```bash
python3 scripts/kb_lint.py   # 必須 exit 0
```

修改 `.github/workflows/` 下的檔案需要帶 `workflow` 權限的 GitHub 登入（例如 `gh auth refresh -s workflow`）。
