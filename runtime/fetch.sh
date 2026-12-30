#!/bin/sh
# Downloads the CodeceptJS that goes into the program:
#   runtime/fetch.sh [DIR, out/CodeceptJS by default]
# runtime/overrides replaces some of its files, so run the tests before you keep a newer commit.
set -eu
url=https://github.com/codeceptjs/CodeceptJS
commit=d4b76242c1045b3ca7b32b08f87fce63dc837252 # 4.0.0-rc.1
here=$(cd "$(dirname "$0")" && pwd)
dir=${1:-$here/../out/CodeceptJS}
test "$(cat "$dir/.git/bloodcept" 2>/dev/null)" != "$commit" || exit 0
rm -rf "$dir"
git init -q "$dir"
git -C "$dir" fetch -q --depth 1 "$url" "$commit"
git -C "$dir" -c advice.detachedHead=false checkout -q FETCH_HEAD
(cd "$dir" && npm install --omit=dev --ignore-scripts --no-package-lock --no-audit --no-fund)
echo "$commit" >"$dir/.git/bloodcept"
