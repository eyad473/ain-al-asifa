#!/usr/bin/env bash
# Offers release/android to installed copies by pushing it to the app-updates branch.
set -euo pipefail
cd "$(dirname "$0")/.."
D=release/android; B=app-updates
git fetch -q origin "$B" 2>/dev/null && P=(-p FETCH_HEAD) || P=()
a=$(git hash-object -w "$D/ain-al-asifa.apk"); v=$(git hash-object -w "$D/version.json")
t=$(printf '100644 blob %s\tain-al-asifa.apk\n100644 blob %s\tversion.json\n' "$a" "$v" | git mktree)
c=$(git commit-tree "$t" "${P[@]}" -F "${MSG:-/dev/stdin}")
git push origin "$c:refs/heads/$B"
