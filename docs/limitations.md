# Limitations

## The browser

Pages are shown by Blood Browser, not by Chromium. Many look different from Chrome in layout or detail, and audio and video are not played. Its own list is in [What works and what doesn't yet](https://github.com/context-dot-dev/blood-browser/blob/v0.1.12/docs/SUPPORT.md#not-yet). It also says that the TLS code has not been audited: do not use real secrets in tests.

## Known problem

On pages of external sites, google.com for example, a step sometimes hung for 10 seconds. It happened in about one of three runs of CodeceptJS's acceptance suite on one afternoon and in none of 13 runs that evening. The cause is not known.

## Behaviour

- **Pages are in the UTC time zone**, whatever the system has. Set `emulate.timezoneId` to change it. In the tests themselves `Date` uses the zone of the system or of `TZ`, but `Intl.DateTimeFormat().resolvedOptions().timeZone` always says UTC.
- **The methods of `page` do not wait.** `page.click`, `page.fill` and the others fail at once when the element is not there yet, and nothing waits for a navigation that a click started. Use the methods of the helper (`helpers.Playwright.click`), or `page.waitForSelector` and `page.waitForFunction`. `page.goto` returns no response.
- **Screenshots show only the visible part of the page.** The second argument of `I.saveScreenshot(name, true)` has no effect.
- **The window cannot be maximized.** `I.resizeWindow('maximize')` fails, and `windowSize: 'maximize'` leaves 1280x720.
- **Proxies are not supported.** `HTTP_PROXY` is not used, and the helper has no option for one.
- Tests share an [HTTP cache](usage.md#http-cache).

## Commands

- bloodcept only runs tests, and nobody can type into a run. `pause()` does nothing and the test goes on.
- `init`, `init:agent`, `skills`, `migrate`, `shell`, `gherkin:init` and all of `generate:` are not in the program, and neither is the MCP server. Use CodeceptJS on Node for them.
- `run-workers` and `run-multiple` are not in it either. Use [`--shard`](ci.md#several-jobs) to divide tests among processes or machines.
- `list` prints errors about `'super' keyword outside a method` between the actions, and some actions twice. The list is complete all the same.

## Plugins

- `pause` and `pauseOnFail` do nothing, as `pause()` does.
- `coverage` stops the run before the first test: `gc is not defined`.
- `sitemap` loads but writes nothing.
- `heal`, `analyze` and other uses of `--ai` were not tried.

## Methods of `I`

A method that is missing fails with `I.mockRoute is not a function`.

- **Request mocking**: `mockRoute`, `stopMockingRoute`, `blockTraffic`, `mockTraffic`, `replayFromHar`. The `vcr` plugin, which records and replays responses, works, and so does the option `blockResources`.
- **Waiting for the network**: `waitForRequest`, `waitForResponse`, `waitForNavigation`, `waitForURL`. `waitInUrl`, `waitUrlEquals` and `waitForFunction` work, and so does `startRecordingTraffic` with `seeTraffic`.
- **Downloads**: `handleDownloads`, `downloadFile`, `seeFileDownloaded`, `grabDownloadedFileNames`.
- **WebSocket messages**: `startRecordingWebSocketMessages` and the methods that go with it.
- **Playwright**: `makeApiRequest`, `setPlaywrightRequestHeaders`, `grabStorageState`, `grabMetrics`, `grabDataFromPerformanceTiming`. The `REST` helper replaces the first, `emulate.extraHTTPHeaders` the second.
- **WebDriver**: `switchToWindow`, `grabAllWindowHandles`, `grabCurrentWindowHandle`, `scrollIntoView`, `forceRightClick`, `defineTimeout`. `switchToNextTab` and `scrollTo` work.
- **All**: `dragSlider`.
- `usePuppeteerTo` and `useWebDriverTo` fail. `usePlaywrightTo` gives a `page` with [some of its methods](usage.md#page-objects-and-custom-helpers), without `browser` and `browserContext`.

## TypeScript

Decorators do not work. In a file with a `namespace`, lines in stack traces can differ from those of the source. A chain of more than 192 files that import one another fails with `Module graph limit`, in JavaScript too; the number of files is not limited in this way.

## Node

Tests see Node 22 as the version, but only a part of its modules is there. The rest can be imported and fails when it is called, with a message such as `crypto.createCipheriv is not supported by bloodcept`.

- **Sockets**: `net`, `tls`, `dgram`, `http2` and `http.createServer`. `fetch` and requests with `http` and `https` work. Packages that open connections themselves, such as database drivers, cannot connect.
- **Child processes** run to their end before anything else goes on, and cannot be given input. A server started from a test or from `bootstrap` blocks the run, so start the application before bloodcept. `fork` fails.
- **Threads**: `worker_threads` and `cluster`.
- **`crypto`**: ciphers, signatures, keys, `scrypt` and `pbkdf2`. MD5, SHA-1, SHA-256 and SHA-512 hashes, HMAC and random values work.
- **`zlib`**: Brotli.
- **Native addons**: packages with `.node` files do not load.
- In a package without `"type": "module"`, a `.js` file that has `import.meta` but no `import` or `export` is read as CommonJS and fails. Add the type or name the file `.mjs`.
