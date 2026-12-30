<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/bloodcept/logo/logo-dark.svg">
    <img alt="bloodcept" src="docs/bloodcept/logo/logo-light.svg" height="72">
  </picture>
</h1>

One executable that runs existing [CodeceptJS](https://codecept.io) tests. It needs no Node, downloads no browser, and CodeceptJS does not have to be installed.

It is [Blood Browser](BLOOD-BROWSER.md), a browser written from scratch in the Blood language, with CodeceptJS 4.0.0-rc.1 packed inside. Tests, page objects, custom helpers and plugins run in the browser's own JavaScript engine.

![Tests that stood on Node, npm packages and Chromium now stand on one file, bloodcept, of 43 MB.](docs/bloodcept/images/one-file.gif)

**Status: experimental.** The browser inside is not Chromium, and parts of CodeceptJS and Node are missing. Read [Limitations](docs/bloodcept/limitations.md) before you rely on the results.

## Install

![With Node and Playwright: install the packages, download a browser, run. With bloodcept: download one file, run.](docs/bloodcept/images/setup.svg)

| System | File |
| --- | --- |
| Linux x86-64 with AVX2 | `bloodcept-linux-x64.tar.gz` |
| Linux Arm64 with dot-product instructions (Armv8.2) | `bloodcept-linux-arm64.tar.gz` |
| macOS 15 or later on Apple silicon | `bloodcept-macos-arm64.tar.gz` |

Linux needs glibc 2.28 or later (Ubuntu 20.04, Debian 10, RHEL 8). There is no program for Windows or Intel Macs.

```sh
curl -fsSL https://github.com/codeceptjs/bloodcept/releases/latest/download/bloodcept-linux-x64.tar.gz | tar -xz
./bloodcept --version        # the version of the CodeceptJS inside
```

On another system, use its file name from the table.

**There is no release yet.** Until the first one, [build the program](docs/bloodcept/development.md#build) or take it from the page of a finished run of the [Release workflow](https://github.com/codeceptjs/bloodcept/actions/workflows/release.yml).

- Move `bloodcept` to a directory in your `PATH`, such as `/usr/local/bin`. The examples below expect it there.
- On macOS, download with `curl` as above. The program is not notarized, so Gatekeeper stops a copy downloaded with a web browser.
- Pages need system fonts to look right, for example the package `fonts-liberation`. Without any, one built-in font is used.
- `install.sh` and `install.ps1` in this repository install Blood Browser, not bloodcept.

## First run

In a project that already has CodeceptJS tests, run `bloodcept run` where you would run `npx codeceptjs run`.

To try it without a project, make a directory with three files.

`codecept.conf.js`:

```js
export const config = {
  tests: './*_test.js',
  output: './output',
  helpers: {
    Playwright: {
      url: 'file://' + import.meta.dirname, // or the address of your application
    },
  },
}
```

`shop.html`:

```html
<h1>Shop</h1>
<label>Name <input></label>
<button onclick="document.querySelector('h1').textContent = 'Hello, ' + document.querySelector('input').value">Greet</button>
```

`shop_test.js`:

```js
Feature('Shop')

Scenario('greets a visitor', ({ I }) => {
  I.amOnPage('/shop.html')
  I.fillField('Name', 'Ann')
  I.click('Greet')
  I.see('Hello, Ann', 'h1')
})
```

```sh
bloodcept run --steps
```

![The steps of the test appear in the terminal, and after each one the page changes: it opens, the name is filled in, the button is clicked, the heading says Hello, Ann.](docs/bloodcept/images/first-run.gif)

The picture is slowed down, the run took about 0.1 s, and its page has some CSS that is not in the example.

## What works and what does not

Works: the usual commands and options of CodeceptJS, configs written for Playwright, Puppeteer or WebDriver, page objects, custom helpers, most plugins, Gherkin, TypeScript without setup, and packages from `node_modules`.

![The helper names Playwright, Puppeteer and WebDriver in a config all lead to Blood Browser.](docs/bloodcept/images/helpers.svg)

Does not work: the interactive shell of `pause()` and everything else that reads from the terminal, `run-workers`, request mocking, downloads, most of Playwright's own API, and packages that open sockets themselves or have native code. The full list is in [Limitations](docs/bloodcept/limitations.md).

On one Linux x86-64 machine the program starts in about 0.3 s, and the acceptance suite of CodeceptJS (129 tests) takes 35 to 45 s, against about 2 minutes with Node and Playwright. The program is about 43 MB.

![The 129 tests of the suite as squares that fill up: bloodcept is done after 35 to 45 seconds, Node with Playwright after about 2 minutes.](docs/bloodcept/images/suite-time.gif)

## How it works

The project stays as it is. CodeceptJS, a JavaScript engine and the browser are inside the program.

![A project with its config, tests, page objects and helpers goes into bloodcept, one executable with CodeceptJS, a JavaScript engine and Blood Browser inside.](docs/bloodcept/images/inside.svg)

The tests run in the main process and every page in a process of its own. [Development](docs/bloodcept/development.md#how-it-works) has the details.

![The main process has the test code and the DevTools front, which exchange messages in memory. Each page is a process of its own, connected by a socket pair.](docs/bloodcept-architecture.svg)

## Documentation

- [Usage](docs/bloodcept/usage.md): commands, configuration, plugins, helpers, TypeScript
- [Continuous integration](docs/bloodcept/ci.md): GitHub Actions, GitLab CI, Docker
- [Limitations](docs/bloodcept/limitations.md): what is missing or behaves differently
- [Development](docs/bloodcept/development.md): how it works, building, releases, updates

## Credits and licence

The browser and its JavaScript engine are [Blood Browser](https://github.com/context-dot-dev/blood-browser) 0.1.12. Its original README is [BLOOD-BROWSER.md](BLOOD-BROWSER.md).

bloodcept is under the [MIT licence](LICENSE). The notices of everything bundled are in `NOTICES.txt` in every release archive.
