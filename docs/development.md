# Development

## How it works

![The main process has the test code and the DevTools front, which exchange messages in memory. Each page is a process of its own, connected by a socket pair.](images/architecture.svg)

The JavaScript of CodeceptJS and of the project runs in a realm of its own in the main process, in the same engine that runs the scripts of pages. It has no DOM. Instead it has a module loader and Node's built-in modules, written in JavaScript on top of a few system calls.

Each page is a separate process, as in Blood Browser. The browser helper sends DevTools messages to the front, the part of Blood Browser that manages tabs and sessions. For the front the test code is one more DevTools client, except that messages are passed in memory and not over a WebSocket. `I.executeScript` runs in the page's process.

CodeceptJS, the packages it needs and the files of `runtime/` are in an archive at the end of the executable.

## What is here

Blood Browser and CodeceptJS are not in this repository. The build downloads both at a fixed commit into `out/`, which git ignores, and changes a little in each.

| Place | What it is |
| --- | --- |
| `build.sh` | the local build: everything below, in order |
| `engine/fetch.sh` | downloads Blood Browser into `out/blood-browser`, applies the patch and adds our files |
| `engine/blood-browser.patch` | the small changes to its files |
| `engine/pkg/app/bloodcept.blood` | the main process: reads the archive, runs the event loop, connects the test code to the front and the network |
| `engine/pkg/app/bloodcept_system.blood` | the system calls: files, commands, output |
| `engine/pkg/engine/js/program.blood` | what JavaScript outside of a page can ask for |
| `engine/typescript/` | a small library in Rust that takes the types out of TypeScript with [swc](https://github.com/swc-project/swc), the code Node uses for it; linked into the engine |
| `engine/save.sh` | brings what you changed in `out/blood-browser` back into `engine/` |
| `runtime/fetch.sh` | downloads CodeceptJS and its packages into `out/CodeceptJS` |
| `runtime/boot.js` | timers, module loading, globals, start of CodeceptJS |
| `runtime/node/` | Node's built-in modules; those without a file here come from [unenv](https://github.com/unjs/unenv) |
| `runtime/overrides/codeceptjs/` | files that replace those of CodeceptJS, mainly `BloodBrowser.js`, the browser helper behind all names |
| `runtime/overrides/modules/` | packages that replace those of npm: `typescript`, made of sucrase, which also compiles what the library in Rust leaves: enums, constructor properties, JSX and CommonJS |
| `runtime/pack.mjs` | bundles the libraries, collects CodeceptJS, writes the archive, the program and `NOTICES.txt` |
| `tests/` | the smoke tests |

The layout of the browser is described in its [Architecture](https://github.com/context-dot-dev/blood-browser/blob/v0.1.13/docs/ARCHITECTURE.md).

## Build

You need Docker, Node, git, and about 20 GB of memory and swap together.

```sh
./build.sh
```

The script downloads Blood Browser and CodeceptJS, compiles the TypeScript library in a Rust container, makes a Docker image with the Blood compiler, compiles the engine to `out/bloodcept-release` and packs CodeceptJS behind it. The result is `out/bloodcept`, a program for Linux, and `out/NOTICES.txt`.

A program built this way needs a glibc as new as that of the image, which is Ubuntu 24.04. It does not start on Debian 12, for example. The released programs are linked against glibc 2.28 by the workflow.

To change the engine, edit `out/blood-browser`, run `build.sh` and, when it works, `engine/save.sh`. `build.sh` keeps your edits: it stops rather than download over them.

## Repack without the compiler

After a change in `runtime/` or in CodeceptJS the engine stays the same, and packing takes seconds:

```sh
cd runtime
npm ci          # once
node pack.mjs
```

`--codeceptjs DIRECTORY` takes CodeceptJS from another place, such as your own checkout with its packages installed, and `--out FILE` writes another program. Pack on the system the program is for: the constants of its Node modules are those of the Node that runs `pack.mjs`.

A pack can also be tried without writing a program: set `BLOODCEPT_PACK` to the path of `out/bloodcept.pack` and run `out/bloodcept-release`.

## Tests

```sh
node tests/smoke.mjs out/bloodcept
```

This serves a few pages and runs the project in `tests/`: page objects, a custom helper, frames, tabs, popups, sessions, a page that cannot be opened, TypeScript, files, processes, a server started by `webServer`, requests, and one test that has to fail.

For a wider check, compare the acceptance suite of CodeceptJS on Node and on bloodcept. In the checkout of CodeceptJS, start its test site with `npm run test-app:start` (it needs PHP), then run the suite with `bloodcept run --config test/acceptance/codecept.Playwright.js`.

## Releases

Publish a release on GitHub with a tag such as `0.1.0`. The [Release workflow](../.github/workflows/release.yml) then builds on Linux x86-64, Linux Arm64 and macOS Arm64, runs the smoke tests with each program, and attaches three archives and `SHA256SUMS` to the release. If one system fails, nothing is attached.

Started by hand (Actions > Release > Run workflow), it builds and tests in the same way but attaches nothing. The archives are then on the page of the run.

The version in the tag is `process.versions.bloodcept` in tests. `bloodcept --version` prints that of CodeceptJS. The macOS program has an ad-hoc signature and is not notarized.

## A newer CodeceptJS

1. Set the commit in `runtime/fetch.sh` and run it, then [repack](#repack-without-the-compiler).
2. If `pack.mjs` stops with `... has changed: it no longer has ...`, a line that it replaces in CodeceptJS is different now. Change the matching `patch(...)` in `pack.mjs`.
3. Compare the files in `runtime/overrides/codeceptjs/` with those they replace. Nothing warns about changes there.
4. Run the [tests](#tests).

## A newer Blood Browser

1. Set the commit in `engine/fetch.sh` and run it.
2. If the patch does not apply, make the changes by hand in `out/blood-browser` and run `engine/save.sh`.
3. If the compiler refuses closures (`second_class_closure`) in files that we do not change, more than 4096 types can be reached from `js.Runtime` ([blood#12246](https://github.com/anomalyco/blood/issues/12246)). Keep what we add to it behind the handle in `js.Program`.
4. If its `install.sh` names a newer Blood compiler, put the same version into `engine/Dockerfile` and `runtime/node/process.js`.
5. [Build](#build) and run the [tests](#tests).
