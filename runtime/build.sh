#!/bin/bash
# Builds out/bloodcept: the engine with the compiler in a container, then CodeceptJS packed behind it.
#   runtime/build.sh [DIR of CodeceptJS, ../CodeceptJS by default]
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
codecept=$(realpath "${1:-$here/../CodeceptJS}")
cd "$here"
image=bloodcept-dev
docker image inspect $image > /dev/null 2>&1 || docker build -t $image --build-arg UID=$(id -u) --build-arg GID=$(id -g) runtime
mkdir -p out/cache
docker run --rm --memory 20g --memory-swap 40g -v "$PWD:/src" -v "$PWD/out/cache:/home/dev/.cache" -w /src $image \
  sh -c 'blood pkg fetch && blood build pkg/app --release -o out/bloodcept-release'
[ -d runtime/node_modules ] || (cd runtime && npm ci)
cd runtime && node pack.mjs --core ../out/bloodcept-release --codeceptjs "$codecept"
