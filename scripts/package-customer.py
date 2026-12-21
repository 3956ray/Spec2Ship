"""Package the two client documents, or the operator workspace on explicit request."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
OFFLINE_TYPES = {".html", ".css", ".js", ".json", ".pdf", ".txt", ".md", ".svg", ".png"}


def operator_sources() -> dict[str, bytes]:
    """Include the project sources without local keys, run records, caches or dependencies."""
    files = {}
    extensions = {".ts", ".mjs", ".mts", ".sol", ".py", ".md", ".sh", ".json"}
    for directory in ("src", "contracts", "scripts", "tests", "docs", "knowledge", ".agents/skills"):
        for path in (ROOT / directory).rglob("*"):
            if not path.is_file() or path.is_symlink() or {"evidence", "__pycache__"}.intersection(path.parts):
                continue
            if path.suffix in extensions or path.name in {"PSTACK-VERSION", "PSTACK-LICENSE"}:
                files[path.relative_to(ROOT).as_posix()] = path.read_bytes()
    for path in WEB.glob("*.mjs"):
        files[path.relative_to(ROOT).as_posix()] = path.read_bytes()
    # Only bundle the fixed public inputs, never ad hoc captures from local runs.
    for name in (
        "package.json", "package-lock.json", "tsconfig.json", "README.md", "README.zh-CN.md",
        "LICENSE", "AGENTS.md", "CHANGELOG.md", "web/README.md", ".github/workflows/kb-lint.yml",
        "fixtures/protocol/delegation.ts", "fixtures/protocol/guardian.json", "fixtures/protocol/identity.json",
        "fixtures/protocol/p17/agent.json", "fixtures/protocol/p17/rillo.json", "fixtures/protocol/p17/keeper.json",
        "fixtures/protocol/feed/h5792424.json", "fixtures/protocol/feed/h5792425.json",
        "src/commerce/schema.sql", "scripts/delivery/assessment.css", "scripts/delivery/ledger.js",
        "scripts/delivery/protocol-view.css", "scripts/delivery/protocol-view.js",
        "scripts/delivery/report.css", "scripts/delivery/reports-en.html",
    ):
        files[name] = (ROOT / name).read_bytes()
    return files


def operator_archive(briefing: Path) -> dict[str, bytes]:
    files = {
        path.relative_to(ROOT).as_posix(): path.read_bytes()
        for path in sorted(WEB.rglob("*"))
        if path.is_file() and path.suffix in OFFLINE_TYPES and path.name != "README.md"
        and all(not part.startswith(".") for part in path.relative_to(WEB).parts)
    }
    files["阅读说明.md"] = briefing.read_bytes()
    files.update(operator_sources())
    files["打开工作台.html"] = (
        '<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
        '<meta http-equiv="refresh" content="0; url=web/customer.html?report=mainnet-refund">'
        '<title>Spec2Ship Risk Passport</title><a href="web/customer.html?report=mainnet-refund">打开内部复核工作台</a></html>'
    ).encode()
    checksums = {name: hashlib.sha256(data).hexdigest() for name, data in files.items()}
    files["SHA256.json"] = (json.dumps(checksums, ensure_ascii=False, indent=2) + "\n").encode()

    return files


def write_archive(destination: Path, briefing: Path | None, operator: bool) -> None:
    if operator:
        if briefing is None:
            raise ValueError("Operator packages require --briefing")
        files = operator_archive(briefing)
        version = json.loads((ROOT / "package.json").read_text())["version"]
        prefix = f"Spec2Ship-{version}-operator/"
    else:
        pair = WEB / "client"
        files = {name: (pair / name).read_bytes() for name in ("指定地址风险护照.html", "指定地址风险护照.pdf")}
        prefix = ""

    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as tmp:
        temporary = Path(tmp.name)
    try:
        with ZipFile(temporary, "w") as package:
            for name, data in sorted(files.items()):
                entry = ZipInfo(prefix + name)
                entry.compress_type = ZIP_DEFLATED
                entry.external_attr = 0o100644 << 16
                package.writestr(entry, data)
        with ZipFile(temporary) as package:
            if set(package.namelist()) != {prefix + name for name in files}:
                raise ValueError("Archive contains unexpected files")
            for name, expected in files.items():
                if package.read(prefix + name) != expected:
                    raise ValueError(f"Archive verification failed for {name}")
        temporary.chmod(0o644)
        os.replace(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)
    print(f"{destination} · {len(files)} files · SHA-256 {hashlib.sha256(destination.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--briefing", type=Path, help="Operator briefing (operator packages only)")
    parser.add_argument("--operator", action="store_true", help="Include the local collector, verifier and signing source")
    args = parser.parse_args()
    write_archive(args.output, args.briefing, args.operator)
