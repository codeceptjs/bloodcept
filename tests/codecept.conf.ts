export const config: CodeceptJS.MainConfig = {
  tests: './*_test.{js,ts}',
  output: './output',
  webServer: { command: process.env.SMOKE_COMMAND!, url: process.env.SMOKE_SERVER!, timeout: 10000 },
  helpers: {
    Playwright: { url: process.env.SMOKE_URL, browser: 'chromium', show: false },
    Heading: { require: './heading_helper.js' },
    FileSystem: {},
  },
  include: {
    form: './pages/form.js',
    first: './pages/first.ts',
    second: './pages/second.ts',
    placed: './pages/placed.ts',
    aliased: './pages/aliased.ts',
  },
  name: 'bloodcept-smoke',
}
