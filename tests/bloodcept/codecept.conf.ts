export const config: CodeceptJS.MainConfig = {
  tests: './*_test.{js,ts}',
  output: './output',
  helpers: {
    Playwright: { url: process.env.SMOKE_URL, browser: 'chromium', show: false },
    Heading: { require: './heading_helper.js' },
    FileSystem: {},
  },
  include: { form: './pages/form.js' },
  name: 'bloodcept-smoke',
}
