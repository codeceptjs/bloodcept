#!/bin/sh
# Downloads Blood Browser and puts our changes into it:
#   engine/fetch.sh [DIR, out/blood-browser by default]
# DIR is kept as it is while engine/ stays the same. After a change in DIR run engine/save.sh.
set -eu
url=https://github.com/context-dot-dev/blood-browser
commit=a14972a33970b607dfe22ae0657918fe6bc9c643 # v0.1.12
here=$(cd "$(dirname "$0")" && pwd)
dir=${1:-$here/../out/blood-browser}
version=$(cat "$here/fetch.sh" "$here/blood-browser.patch" $(find "$here/pkg" -type f | LC_ALL=C sort) | cksum)
if test -e "$dir/.git"; then
    test "$(cat "$dir/.git/bloodcept" 2>/dev/null)" != "$version" || exit 0
    if test -n "$(git -C "$dir" diff --name-only; git -C "$dir" ls-files --others --exclude-standard)"; then
        echo "$dir has changes that are not in engine/. Save them with engine/save.sh or delete the directory." >&2
        exit 1
    fi
fi
rm -rf "$dir"
git init -q "$dir"
git -C "$dir" fetch -q --depth 1 "$url" "$commit"
git -C "$dir" -c advice.detachedHead=false checkout -q FETCH_HEAD
git -C "$dir" apply "$here/blood-browser.patch"
cp -R "$here/pkg" "$dir"
echo /pkg/app/native/ >>"$dir/.git/info/exclude" # from engine/typescript/build.sh
git -C "$dir" add -A
echo "$version" >"$dir/.git/bloodcept"
