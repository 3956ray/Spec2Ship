#!/usr/bin/env bash
# Copy the pstack skills Spec2Ship uses into .agents/skills/ so Codex and Antigravity can read them.
# pstack: https://github.com/cursor/plugins/tree/main/pstack (MIT, Copyright (c) 2026 Lauren Tan)
# Usage: scripts/vendor-pstack.sh [git-ref]   (default: main; pin a commit SHA for reproducibility)
set -euo pipefail
REF="${1:-main}"
ROOT="$(git rev-parse --show-toplevel)"
DEST="$ROOT/.agents/skills"
SKILLS=(create-verification-skill maintain-verification-skill correct reflect principle-encode-lessons-in-structure principle-prove-it-works)
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
git clone --quiet --depth 1 --filter=blob:none --sparse --branch "$REF" https://github.com/cursor/plugins.git "$TMP/plugins" 2>/dev/null \
  || { git clone --quiet --filter=blob:none --sparse https://github.com/cursor/plugins.git "$TMP/plugins"; git -C "$TMP/plugins" checkout --quiet "$REF"; }
git -C "$TMP/plugins" sparse-checkout set --no-cone /pstack/skills/ /pstack/LICENSE
SHA="$(git -C "$TMP/plugins" rev-parse HEAD)"
for s in "${SKILLS[@]}"; do
  rm -rf "${DEST:?}/$s"
  cp -R "$TMP/plugins/pstack/skills/$s" "$DEST/$s"
  echo "vendored $s"
done
cp "$TMP/plugins/pstack/LICENSE" "$DEST/PSTACK-LICENSE"
printf 'cursor/plugins@%s\n' "$SHA" > "$DEST/PSTACK-VERSION"
echo "pstack skills vendored at cursor/plugins@$SHA. Note: create-verification-skill writes to .cursor/skills/ by default; in this repo generate into .agents/skills/verify-spec2ship/ instead."
