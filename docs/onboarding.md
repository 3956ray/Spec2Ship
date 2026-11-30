# 新同事 30 分鐘上手

目標：30 分鐘內知道我們在做什麼、為什麼、做到哪了、你負責什麼。

## 0–5 分鐘：產品是什麼
1. 讀 [README.md](../README.md) 的一句話。
2. 讀 [knowledge/glossary.md](../knowledge/glossary.md)，統一用詞。

## 5–15 分鐘：我們已經決定了什麼、為什麼
3. 讀 [knowledge/decisions/](../knowledge/decisions/) 裡所有 `accepted` 的 ADR（每份一頁，看「決定」和「證據」兩節就夠）。
4. 讀 [knowledge/index.md](../knowledge/index.md)，知道知識庫裡有哪些頁。標「不確定」的是我們還沒驗證的風險，最值得你挑戰。

## 15–25 分鐘：最近發生了什麼
5. `knowledge/log.md` 最後 20 條：`grep "^## \[" knowledge/log.md | tail -20`
6. 最近一份 [docs/sync/](sync/) 週同步紀錄。
7. GitHub 上 open 的 PR 和 issue。

## 25–30 分鐘：怎麼一起工作
8. 讀 [docs/collaboration.md](collaboration.md) 第 2 節（誰負責什麼）和第 4 節（流程）。
9. 讀 [AGENTS.md](../AGENTS.md) 第 1 節的硬性規則——它們對人也適用。

## 環境設定
```bash
cd /Users/<you>/Documents/MetaEarth   # 和大家同名的根目錄
git clone https://github.com/3956ray/Spec2Ship.git
git clone <Spec2Ship-private 的網址>    # 向 mang sheng 申請權限
cd Spec2Ship && python3 scripts/kb_lint.py   # 應該 exit 0
```
- 用 Codex / Antigravity 時，在 `Spec2Ship/` 開啟專案，它們會自動讀 `AGENTS.md` 和 `.agents/skills/`。
- 想用 Obsidian 瀏覽知識庫：直接把 `Spec2Ship/knowledge/` 開成 vault（純 Markdown，不需要外掛）。

## 第一週你可以做的
- 在任何研究頁的「不確定」項目下留言你的看法或新證據（開 PR）。
- 遇到看不懂或前後矛盾的地方，記一筆到 `knowledge/lessons/LESSONS.md`——那正是我們要修的。
