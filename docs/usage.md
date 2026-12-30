# Usage

![A project with its config, tests, page objects and helpers goes into bloodcept, one executable with CodeceptJS, a JavaScript engine and Blood Browser inside.](images/inside.svg)

## Commands

`bloodcept` takes the commands and options of `codeceptjs` ([reference](https://codecept.io/commands)):

```sh
bloodcept run                          # all tests
bloodcept run shop_test.js --steps     # one file, with its steps
bloodcept run --grep @smoke            # by tag
bloodcept run --last-failed            # what failed in the last run
bloodcept run --shard 1/4              # a quarter of the test files
bloodcept run -p junitReporter         # with a plugin
bloodcept run -c codecept.ci.conf.js   # with another config
bloodcept dry-run                      # list the tests
bloodcept check                        # try the config and the browser
```

`run` exits with 0 when all tests passed and with 1 otherwise. Ctrl+C ends it with 130.

It only runs tests: the commands that set up a project, and `run-workers` and `run-multiple`, [are not in it](limitations.md#commands).

A project always gets the CodeceptJS inside the program, whatever version is in its `node_modules`. Tests written for CodeceptJS 3 may need the [changes for version 4](https://codecept.io/migration-4).

## Browser helpers

These helper names all mean the browser inside: `Playwright`, `Puppeteer`, `WebDriver`, `Obscura`, `Lightpanda`, `Moli` and `Kitesurf`. No driver package, browser or server is needed, and `browser: 'firefox'` changes nothing. `CDPBrowser` and `Appium` do not work.

![The helper names Playwright, Puppeteer and WebDriver in a config all lead to Blood Browser.](images/helpers.svg)

These options are used:

| Option | Meaning |
| --- | --- |
| `url` | base address; `file://` addresses work too |
| `waitForTimeout` | limit of `waitFor*` steps, 1000 by default |
| `getPageTimeout` | limit for loading a page, 30000 by default |
| `waitForAction` | pause after a click, a key press and the like, 100 by default |
| `waitForNavigation` | `load` (default), `domcontentloaded` or `networkidle` |
| `windowSize` | `'1280x720'` by default |
| `userAgent`, `locale`, `colorScheme` | as in Playwright |
| `emulate` | `viewport`, `deviceScaleFactor`, `isMobile`, `hasTouch`, `userAgent`, `locale`, `timezoneId`, `colorScheme`, `extraHTTPHeaders` |
| `basicAuth` | `{ username, password }` |
| `ignoreHTTPSErrors` | accept certificates that are not trusted |
| `blockResources` | types not to load: `'image'`, `'media'`, `'font'`, `'stylesheet'` |
| `keepCookies`, `keepBrowserState` | keep cookies, or cookies and storage, between tests |
| `defaultPopupAction` | `'accept'` (default) or `'cancel'` |
| `strict` | fail when a locator matches several elements |
| `httpCache` | `false` switches off the [shared cache](#http-cache) |

Times are in milliseconds. With `Obscura`, `Lightpanda`, `Moli` and `Kitesurf`, `waitForTimeout` and `getPageTimeout` are in seconds, as they are in CodeceptJS.

```js
helpers: {
  Playwright: {
    url: 'http://localhost:8080',
    waitForTimeout: 5000,
    emulate: {
      viewport: { width: 390, height: 800 },
      locale: 'de-DE',
      timezoneId: 'Europe/Berlin',
    },
  },
}
```

The second argument of `session('name', { ... })` takes the same options as `emulate`.

These options are ignored with a message at the start of the run: `video`, `trace`, `recordVideo`, `recordHar`, `bypassCSP`, `storageState`, `electron`, `chromium.browserWSEndpoint` and `chromium.cdpConnection`. Every other option, such as `show`, `restart` or `chromium.args`, is ignored without one.

### HTTP cache

All tests of a run share one HTTP cache, so a script or an image that the server allows to be cached is downloaded once per run. When the server wants to be asked each time (`max-age=0` or `no-cache` with an `ETag`), later tests ask, and it answers without sending the file again. In Playwright every test starts with an empty cache. To load everything again in each test, set `httpCache: false` in the config of the helper.

What was requested with a cookie is shared only when it is a script, a style sheet or a font, so that a test never sees pages, data or pictures of the user of another test. `Cache-Control: private`, `Vary: Cookie` and `Set-Cookie` in the response prevent that too.

The cache is a directory in `TMPDIR` (or `/tmp`) that is removed when the run ends.

## Other helpers

`REST`, `JSONResponse` and `FileSystem` work as usual.

## Plugins

Tried and working: `screenshot` (on by default for failed tests), `screencast`, `aiTrace`, `pageInfo`, `junitReporter`, `customReporter`, `retryFailedStep`, `autoDelay`, `stepTimeout`, `auth`, `vcr` and `expose`. Plugins of your own are loaded with `require`, as usual.

`screencast` saves an animated PNG (`.apng`), which web browsers can show, and with `subtitles: true` an `.srt` file. The captions that Playwright draws into its video are missing.

`pause` and `pauseOnFail` do nothing. `coverage` and `sitemap` [do not work](limitations.md#plugins).

## Page objects and custom helpers

They need no changes as long as they use `I` and the methods of helpers:

```js
import Helper from '@codeceptjs/helper'

export default class Shop extends Helper {
  async greet(name) {
    const { Playwright } = this.helpers
    await Playwright.fillField('Name', name)
    await Playwright.click('Greet')
    return Playwright.grabTextFrom('h1')
  }
}
```

There is no Playwright behind the helper, but `helpers.Playwright.page` and `I.usePlaywrightTo` have the most used methods of its `page`:

- `goto`, `reload`, `url`, `title`, `content`, `evaluate`, `screenshot`, `setViewportSize`, `isClosed`
- `waitForSelector`, `waitForFunction`, `waitForTimeout`
- `$`, `$$`, `click`, `dblclick`, `hover`, `focus`, `check`, `uncheck`, `fill`, `type`, `press`
- `textContent`, `innerText`, `innerHTML`, `inputValue`, `getAttribute`, `isVisible`, `isEnabled`, `isDisabled`, `isChecked`
- `on` and `off` for `console` and `pageerror`
- `keyboard`: `down`, `up`, `press`, `type`; `mouse`: `move`, `click`, `dblclick`

Anything else, `page.locator` for example, fails with a message that names the method. These methods [do not wait](limitations.md#behaviour) as Playwright's do.

## TypeScript

Tests, page objects, helpers and `codecept.conf.ts` work without setup. Types are removed, not checked, so run `tsc` separately if you want them checked. The aliases in `paths` of the nearest `tsconfig.json` are followed. Removing types costs almost no time: 240 files of 5 KB each add about 0.1 s to a run. `tsx` and `ts-node` may stay in the config; they do nothing. Some features of TypeScript [are missing](limitations.md#typescript).

For completion in an editor, `bloodcept def .` writes `steps.d.ts`. It refers to the types of the `codeceptjs` package from npm, so that package has to be installed for the editor.

## Packages from npm

Packages are found in `node_modules` by the rules of Node, both ES modules and CommonJS. Install them with npm as usual; Node is not needed to run the tests. `codeceptjs`, `@codeceptjs/helper`, `tsx` and `ts-node` always come from inside the program.

What a package can use of Node is described in [Limitations](limitations.md#node).

## The browser alone

`bloodcept browser` is the `blood-browser` command, with everything described in [its README](https://github.com/context-dot-dev/blood-browser/blob/v0.1.12/README.md#commands):

```sh
bloodcept browser screenshot http://localhost:8080 -o page.png
bloodcept browser markdown http://localhost:8080
bloodcept browser serve --cdp --port=9222     # a DevTools server
bloodcept browser --help
```
