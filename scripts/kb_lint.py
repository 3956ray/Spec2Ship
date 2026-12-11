#!/usr/bin/env python3
"""Deterministic checks for the Spec2Ship knowledge base and repo hygiene.

Run from anywhere inside the repo:  python3 scripts/kb_lint.py
Exit 0 = clean. Each failure names the file and what to fix. Standard library only.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KB = ROOT / "knowledge"
errors: list[str] = []
warnings: list[str] = []

SKIP_DIRS = {".git", "node_modules", "evidence"}
MD_LINK = re.compile(r"\[[^\]]*\]\(([^)\s]+)\)")
SOURCE_ID = re.compile(r"\bS-\d{4}\b")
SECRET_PATTERNS = {
    "Google API key": re.compile(r"AIza[0-9A-Za-z_\-]{35}"),
    "OpenAI key": re.compile(r"\bsk-(?:proj-)?[A-Za-z0-9_\-]{20,}"),
    "GitHub token": re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}"),
    "private key block": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
}
REQUIRED_FM = {"research": ["title", "status", "owner", "updated", "sources", "confidential"],
               "decisions": ["id", "title", "status", "date", "deciders", "sources", "confidential"]}
ADR_STATUS = {"proposed", "accepted", "rejected", "superseded"}


def rel(p: Path) -> str:
    return str(p.relative_to(ROOT))


def repo_files(suffixes: tuple[str, ...]) -> list[Path]:
    out = []
    for p in ROOT.rglob("*"):
        parts = p.relative_to(ROOT).parts
        # Run-local snapshots keep the source document's original relative links.
        if parts[:2] == ("tmp", "workflows"):
            continue
        if p.is_file() and p.suffix in suffixes and not (set(parts) & SKIP_DIRS):
            out.append(p)
    return sorted(out)


def frontmatter(text: str) -> dict[str, str] | None:
    if not text.startswith("---\n"):
        return None
    end = text.find("\n---", 4)
    if end == -1:
        return None
    fm = {}
    for line in text[4:end].splitlines():
        m = re.match(r"^([A-Za-z_]+):\s*(.*)$", line)
        if m:
            fm[m.group(1)] = m.group(2).strip()
    return fm


def strip_code(text: str) -> str:
    return re.sub(r"```.*?```", "", text, flags=re.S)


def check_secrets_and_confidential() -> None:
    for p in repo_files((".md", ".py", ".sh", ".yml", ".yaml", ".json", ".ts", ".tsx", ".js", ".sol", ".toml", ".txt")):
        text = p.read_text(encoding="utf-8", errors="replace")
        for name, pat in SECRET_PATTERNS.items():
            if pat.search(text):
                errors.append(f"{rel(p)}: looks like a {name}. Remove it and rotate the key; secrets live in env vars only.")
        if p.suffix == ".md":
            fm = frontmatter(text) or {}
            if fm.get("confidential", "").lower() == "true":
                errors.append(f"{rel(p)}: confidential: true — move this file to the Spec2Ship-private repo.")


def check_links() -> None:
    for p in repo_files((".md",)):
        text = strip_code(p.read_text(encoding="utf-8"))
        for target in MD_LINK.findall(text):
            if re.match(r"^(https?:|mailto:|#)", target) or "<" in target:
                continue
            path = target.split("#", 1)[0]
            if path and not (p.parent / path).resolve().exists():
                errors.append(f"{rel(p)}: broken link -> {target}")


def check_index() -> None:
    index = KB / "index.md"
    if not index.exists():
        errors.append("knowledge/index.md is missing.")
        return
    linked = {(KB / t.split('#', 1)[0]).resolve() for t in MD_LINK.findall(index.read_text(encoding="utf-8"))
              if not re.match(r"^(https?:|#)", t)}
    for p in sorted(KB.rglob("*.md")):
        if p.name == "index.md":
            continue
        if p.resolve() not in linked:
            errors.append(f"{rel(p)}: not listed in knowledge/index.md — add a one-line entry.")


def registry_ids() -> set[str]:
    reg = KB / "sources" / "registry.md"
    ids: list[str] = []
    for line in reg.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^\|\s*(S-\d{4})\s*\|", line)
        if m:
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            ids.append(m.group(1))
            if len(cells) < 9:
                errors.append(f"knowledge/sources/registry.md: {m.group(1)} has {len(cells)} columns, expected 9.")
                continue
            url, kind, grade, accessed = cells[2], cells[3], cells[4], cells[6]
            if not url.startswith("http"):
                errors.append(f"knowledge/sources/registry.md: {m.group(1)} needs a URL.")
            if kind not in {"一手", "二手", "社群"}:
                errors.append(f"knowledge/sources/registry.md: {m.group(1)} type must be 一手/二手/社群.")
            if grade not in {"A", "B", "C", "D"}:
                errors.append(f"knowledge/sources/registry.md: {m.group(1)} grade must be A-D.")
            if not re.match(r"^\d{4}-\d{2}-\d{2}$", accessed):
                errors.append(f"knowledge/sources/registry.md: {m.group(1)} needs an access date YYYY-MM-DD (LE-001).")
    dupes = {i for i in ids if ids.count(i) > 1}
    for d in sorted(dupes):
        errors.append(f"knowledge/sources/registry.md: duplicate ID {d}.")
    return set(ids)


def check_pages(known: set[str]) -> None:
    for sub, fields in REQUIRED_FM.items():
        for p in sorted((KB / sub).glob("*.md")):
            if p.name in {"README.md", "_template.md"}:
                continue
            text = p.read_text(encoding="utf-8")
            fm = frontmatter(text)
            if fm is None:
                errors.append(f"{rel(p)}: missing YAML frontmatter (see knowledge/SCHEMA.md).")
                continue
            for f in fields:
                if f not in fm or fm[f] in {"", "<人>", "YYYY-MM-DD"}:
                    errors.append(f"{rel(p)}: frontmatter field '{f}' is missing or unfilled.")
            if sub == "decisions" and fm.get("status") not in ADR_STATUS:
                errors.append(f"{rel(p)}: ADR status must be one of {sorted(ADR_STATUS)}.")
            if fm.get("sources") in {"[]", ""}:
                if sub == "research" or "判斷，無外部證據" not in text:
                    errors.append(f"{rel(p)}: cite at least one source ID in 'sources'.")
    for p in sorted(KB.rglob("*.md")) + [ROOT / "AGENTS.md"] + sorted((ROOT / "docs").rglob("*.md")):
        if not p.exists() or p.name == "_template.md":
            continue
        for sid in sorted(set(SOURCE_ID.findall(strip_code(p.read_text(encoding="utf-8"))))):
            if sid not in known:
                errors.append(f"{rel(p)}: cites {sid}, which is not in knowledge/sources/registry.md.")


def check_lessons() -> None:
    path = KB / "lessons" / "LESSONS.md"
    text = path.read_text(encoding="utf-8")
    entries = re.split(r"^### (?=LE-\d{3})", text.split("## 條目\n", 1)[-1], flags=re.M)[1:]
    seen_ids = []
    for e in entries:
        lid = e.split()[0]
        seen_ids.append(lid)
        status = (re.search(r"^- status:\s*(\S+)", e, re.M) or [None, ""])[1]
        seen = int((re.search(r"^- seen:\s*(\d+)", e, re.M) or [None, "0"])[1])
        promoted_to = (re.search(r"^- promoted_to:\s*(.*)$", e, re.M) or [None, ""])[1].strip()
        if status not in {"candidate", "promotion_pending", "promoted", "rejected"}:
            errors.append(f"LESSONS.md {lid}: unknown status '{status}'.")
        if seen >= 3 and status not in {"promoted", "rejected"}:
            errors.append(f"LESSONS.md {lid}: seen {seen} times but still '{status}'. Promote it (architecture > check > test > skill > rule) or mark rejected with a reason.")
        elif seen == 2 and status == "candidate":
            errors.append(f"LESSONS.md {lid}: seen twice — set status: promotion_pending so the weekly sync reviews it.")
        if status == "promoted" and promoted_to in {"", "null"}:
            errors.append(f"LESSONS.md {lid}: promoted but promoted_to is empty.")
    dupes = {i for i in seen_ids if seen_ids.count(i) > 1}
    for d in sorted(dupes):
        errors.append(f"LESSONS.md: duplicate ID {d}.")


def check_agents_md() -> None:
    text = (ROOT / "AGENTS.md").read_text(encoding="utf-8")
    if len(text.encode()) > 24 * 1024:
        errors.append("AGENTS.md is over 24 KiB (Codex stops at 32 KiB total). Move detail into docs/ or a skill.")
    section = text.split("## 1.", 1)[-1].split("\n## ", 1)[0]
    rules = re.findall(r"^\d+\. ", section, re.M)
    if len(rules) > 15:
        errors.append(f"AGENTS.md section 1 has {len(rules)} hard rules (max 15). Merge or enforce some with checks.")


def check_skills() -> None:
    for skill in sorted((ROOT / ".agents" / "skills").glob("*/SKILL.md")):
        fm = frontmatter(skill.read_text(encoding="utf-8")) or {}
        for f in ("name", "description"):
            if not fm.get(f):
                errors.append(f"{rel(skill)}: frontmatter needs '{f}' or the tools will not register the skill.")
        if fm.get("name") and fm["name"] != skill.parent.name:
            errors.append(f"{rel(skill)}: name '{fm['name']}' must match folder '{skill.parent.name}'.")


def main() -> int:
    check_secrets_and_confidential()
    check_links()
    check_index()
    known = registry_ids()
    check_pages(known)
    check_lessons()
    check_agents_md()
    check_skills()
    for w in warnings:
        print(f"warning: {w}")
    for e in errors:
        print(f"error: {e}")
    print(f"kb_lint: {len(errors)} error(s), {len(warnings)} warning(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
