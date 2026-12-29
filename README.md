# bloodcept

One file that runs CodeceptJS tests: no Node, no browser and no `npm install` of CodeceptJS needed.

```
cd my-project
bloodcept run                 # the same commands and options as codeceptjs
bloodcept run --grep @smoke
bloodcept browser --help      # the browser it is made of
```

It is [Blood Browser](BLOOD-BROWSER.md) with CodeceptJS inside. The JavaScript of CodeceptJS, of its plugins and of your tests, page objects and helpers runs in the browser's own engine; pages are processes next to it.

## What it does with a config

- `Playwright`, `Puppeteer`, `WebDriver`, `Obscura`, `Lightpanda`, `Moli` and `Kitesurf` all mean the browser inside. Their options for timeouts, waiting, window size, emulation and basic auth are used; `video`, `trace` and other recording options are ignored with a message.
- The `screencast` plugin records an animated PNG (`.apng`) and subtitles, without the captions Playwright draws into its video.
- Other helpers (REST, ApiDataFactory, FileSystem, your own) and plugins run as they are. Packages they import are taken from the project's `node_modules`.
- TypeScript tests, page objects and configs need no loader. Types are removed, not checked. `namespace`, decorators and `paths` of `tsconfig.json` don't work yet.
- Tests of one run share an HTTP cache, which Playwright's do not. Turn it off with `httpCache: false` in the helper's config.

## What is missing

- `run-workers` and `run-multiple`, `pause()` and other terminal input, native addons, servers started inside the test process.
- Playwright's own API. `usePlaywrightTo` and `helpers.Playwright.page` have the most used methods of `page`; the rest fails with a message that names the method.
- Request mocking (`mockRoute`), `waitForRequest`, `waitForResponse`, downloads, HAR and WebSocket recording.
- Of Node's modules: sockets (`net`, `tls`, `dgram`, `http2`), `cluster`, worker threads and Brotli. Importing them works, calling them fails with a message that names the function.
- Only Linux x86-64 has been built and tried.

## Building

```
runtime/build.sh ../CodeceptJS
```

This needs Docker for the compiler and Node for packing. After a change in `runtime/` or CodeceptJS alone, `cd runtime && node pack.mjs --core ../out/bloodcept-release` is enough and takes seconds.

- `pkg/app/bloodcept.blood`, `pkg/app/bloodcept_system.blood`, `pkg/engine/js/program.blood`: the process, its event loop and what JavaScript can ask of the system.
- `runtime/boot.js`, `runtime/node/`: module loading, timers and Node's built-in modules. `runtime/pack.mjs` bundles the libraries behind them; modules without a file here come from [unenv](https://github.com/unjs/unenv).
- `runtime/overrides/`: files that replace those of CodeceptJS, mainly the browser helper.
