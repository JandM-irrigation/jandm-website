#!/usr/bin/env bash
set -euo pipefail
test "$(git rev-parse HEAD)" = "$1"
# Compare all tracked files and new files, including ignored generator outputs in a fresh checkout.
before=$(git ls-files --others | sha256sum)
node tools/build.mjs
git diff --exit-code HEAD --
test "$(git ls-files --others | sha256sum)" = "$before"
node tools/check-site.mjs
