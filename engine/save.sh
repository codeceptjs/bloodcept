#!/bin/sh
# Brings what was changed in the downloaded Blood Browser back into engine/:
#   engine/save.sh [DIR, out/blood-browser by default]
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dir=$(cd "${1:-$here/../out/blood-browser}" && pwd)
git -C "$dir" add -A
git -C "$dir" -c diff.noprefix=false -c diff.mnemonicPrefix=false diff --cached --diff-filter=M >"$here/blood-browser.patch"
rm -rf "$here/pkg"
git -C "$dir" diff --cached --diff-filter=A --name-only | while read -r file; do
    mkdir -p "$here/$(dirname "$file")"
    cp "$dir/$file" "$here/$file"
done
cat "$here/fetch.sh" "$here/blood-browser.patch" $(find "$here/pkg" -type f | LC_ALL=C sort) | cksum >"$dir/.git/bloodcept"
