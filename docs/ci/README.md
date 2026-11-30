# CI 待啟用

`kb-lint.yml` 要放到 `.github/workflows/kb-lint.yml` 才會在每個 PR 自動跑 `scripts/kb_lint.py`。
這次推送用的 GitHub token 沒有 `workflow` 權限，所以先放在這裡。由 repo 擁有者在本機執行：

```bash
mkdir -p .github/workflows && git mv docs/ci/kb-lint.yml .github/workflows/kb-lint.yml
git commit -m "ci: enable kb-lint" && git push
```
