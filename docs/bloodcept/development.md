# Development

## How it works

![The main process has the test code and the DevTools front, which exchange messages in memory. Each page is a process of its own, connected by a socket pair.](../bloodcept-architecture.svg)

The JavaScript of CodeceptJS and of the project runs in a realm of its own in the main process, in the same engine that runs the scripts of pages. It has no DOM. Instead it has a module loader and Node's built-in modules, written in JavaScript on top of a few system calls.

Each page is a separate process, as in Blood Browser. The browser helper sends DevTools messages to the front, the part of Blood Browser that manages tabs and sessions. For the front the test code is one more DevTools client, except that messages are passed in memory and not over a WebSocket. `I.executeScript` runs in the page's process.

CodeceptJS, the packages it needs and the files of `runtime/` are in an archive at the end of the executable.

## Our files

Everything else in the repository is Blood Browser; its layout is described in [Architecture](../ARCHITECTURE.md).

| Place | What it is |
| --- | --- |
| `pkg/app/bloodcept.blood` | the main process: reads the archive, runs the event loop, connects the test code to the front and the network |
| `pkg/app/bloodcept_system.blood` | the system calls: files, commands, output |
| `pkg/engine/js/program.blood` | what JavaScript outside of a page can ask for |
| `runtime/boot.js` | timers, module loading, globals, start of CodeceptJS |
| `runtime/node/` | Node's built-in modules; those without a file here come from [unenv](https://github.com/unjs/unenv) |
| `runtime/overrides/codeceptjs/` | files that replace those of CodeceptJS, mainly `BloodBrowser.js`, the browser helper behind all names |
| `runtime/overrides/modules/` | packages that replace those of npm: `typescript`, made of sucrase |
| `runtime/pack.mjs` | bundles the libraries, collects CodeceptJS, writes the archive, the program and `NOTICES.txt` |
| `runtime/build.sh`, `runtime/Dockerfile` | the local build |
| `tests/bloodcept/` | the smoke tests |

A few files of Blood Browser have small changes. With [its tags](#a-newer-blood-browser) fetched, `git diff v0.1.12 -- pkg` shows them.

## Build

You need Docker, Node, about 20 GB of memory and swap together, and a checkout of CodeceptJS next to this repository with its packages installed:

```sh
git clone https://github.com/codeceptjs/CodeceptJS ../CodeceptJS
git -C ../CodeceptJS checkout COMMIT     # CODECEPTJS_REF in .github/workflows/release.yml
(cd ../CodeceptJS && npm install --omit=dev --ignore-scripts)
runtime/build.sh                         # or runtime/build.sh DIRECTORY_OF_CODECEPTJS
```

The script makes a Docker image with the Blood compiler, compiles the engine to `out/bloodcept-release` and packs CodeceptJS behind it. The result is `out/bloodcept`, a program for Linux, and `out/NOTICES.txt`.

A program built this way needs a glibc as new as that of the image, which is Ubuntu 24.04. It does not start on Debian 12, for example. The released programs are linked against glibc 2.28 by the workflow.

## Repack without the compiler

After a change in `runtime/` or in CodeceptJS the engine stays the same, and packing takes seconds:

```sh
cd runtime
npm ci          # once
node pack.mjs --core ../out/bloodcept-release
```

`--codeceptjs DIRECTORY` takes CodeceptJS from another place than `../CodeceptJS`, and `--out FILE` writes another program. Pack on the system the program is for: the constants of its Node modules are those of the Node that runs `pack.mjs`.

A pack can also be tried without writing a program: set `BLOODCEPT_PACK` to the path of `out/bloodcept.pack` and run `out/bloodcept-release`.

## Tests

```sh
node tests/bloodcept/smoke.mjs out/bloodcept
```

This serves a few pages and runs the project in `tests/bloodcept`: page objects, a custom helper, frames, tabs, popups, sessions, a page that cannot be opened, TypeScript, files, commands and requests, and one test that has to fail.

For a wider check, compare the acceptance suite of CodeceptJS on Node and on bloodcept. In the checkout of CodeceptJS, start its test site with `npm run test-app:start` (it needs PHP), then run the suite with `bloodcept run --config test/acceptance/codecept.Playwright.js`.

The other directories in `tests/` are Blood Browser's.

## Releases

Publish a release on GitHub with a tag such as `v0.1.0`. The [Release workflow](../../.github/workflows/release.yml) then builds on Linux x86-64, Linux Arm64 and macOS Arm64, runs the smoke tests with each program, and attaches three archives and `SHA256SUMS` to the release. If one system fails, nothing is attached.

Started by hand (Actions > Release > Run workflow), it builds and tests in the same way but attaches nothing. The archives are then on the page of the run.

The version in the tag is `process.versions.bloodcept` in tests. `bloodcept --version` prints that of CodeceptJS. The macOS program has an ad-hoc signature and is not notarized.

## A newer CodeceptJS

1. Check out the new version, run `npm install` in it and [repack](#repack-without-the-compiler).
2. If `pack.mjs` stops with `... has changed: it no longer has ...`, a line that it replaces in CodeceptJS is different now. Change the matching `patch(...)` in `pack.mjs`.
3. Compare the files in `runtime/overrides/codeceptjs/` with those they replace. Nothing warns about changes there.
4. Run the [tests](#tests).
5. Set `CODECEPTJS_REF` in `.github/workflows/release.yml` to the new commit.

## A newer Blood Browser

```sh
git remote add upstream https://github.com/context-dot-dev/blood-browser
git fetch upstream --tags
git merge TAG
```

A trial merge of its main branch in December 2026 had conflicts in these places:

- `.github/workflows/`: its workflows are deleted here. Delete them again and keep our `release.yml`.
- `README.md`: keep ours, and put the new text of theirs into `BLOOD-BROWSER.md`.
- `pkg/app/main.blood`: keep the two lines that start bloodcept before the arguments are read.

If `install.sh` names a newer Blood compiler, put the same version into `runtime/Dockerfile` and `runtime/node/process.js`, and remove the Docker image `bloodcept-dev` so that it is built again. Then [build](#build) and run the [tests](#tests).
