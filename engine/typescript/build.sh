#!/bin/sh
# Compiles this library into out/blood-browser, where the engine is linked with it, and writes the licences of what is in
# it to out/typescript/NOTICES.txt. Run engine/fetch.sh before.
set -eu
cd "$(dirname "$0")"
out=$(cd ../../out && pwd)
export CARGO_HOME="${CARGO_HOME:-$HOME/.cargo}"
cargo build --release --locked --target-dir "$out/typescript"
mkdir -p "$out/blood-browser/pkg/app/native"
cp "$out/typescript/release/libbloodcept_typescript.a" "$out/blood-browser/pkg/app/native/"
cargo tree --locked --edges normal,no-proc-macro --prefix none --format '{p}|{l}' | sed 's/ (\*)$//' | sort -u | grep -v '^bloodcept_typescript ' | while IFS='|' read -r crate licence; do
    name=${crate%% *}
    version=${crate#* v}
    version=${version%% *}
    printf '======== %s %s ========\n\nLicence: %s\n\n' "$name" "$version" "$licence"
    for dir in "$CARGO_HOME"/registry/src/*/"$name-$version"; do
        text=$(find "$dir" -maxdepth 1 -iname '*license*mit*' | head -1)
        test -n "$text" || text=$(find "$dir" -maxdepth 1 -type f \( -iname 'licen[cs]e*' -o -iname 'copying*' -o -iname 'notice*' \) | head -1)
        test -z "$text" || cat "$text"
        break
    done
    printf '\n\n'
done >"$out/typescript/NOTICES.txt"
printf '======== The Rust standard library ========\n\nLicence: MIT OR Apache-2.0, https://github.com/rust-lang/rust/blob/master/COPYRIGHT\n' >>"$out/typescript/NOTICES.txt"
