#!/bin/sh
# Builds out/bloodcept: downloads Blood Browser and CodeceptJS, compiles the engine in a container and puts CodeceptJS behind it.
set -eu
cd "$(dirname "$0")"
engine/fetch.sh
runtime/fetch.sh
docker build -q -t bloodcept-dev --build-arg UID="$(id -u)" --build-arg GID="$(id -g)" engine
mkdir -p out/cache out/cargo
docker run --rm --user "$(id -u):$(id -g)" -e CARGO_HOME=/src/out/cargo -v "$PWD:/src" rust:1.101.0-slim-bookworm /src/engine/typescript/build.sh
docker run --rm --memory 20g --memory-swap 40g -v "$PWD:/src" -v "$PWD/out/cache:/home/dev/.cache" -w /src/out/blood-browser bloodcept-dev \
    sh -c 'blood pkg fetch && blood build pkg/app --release -o ../bloodcept-release'
cd runtime
test -d node_modules || npm ci
node pack.mjs
