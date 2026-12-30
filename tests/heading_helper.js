import Helper from '@codeceptjs/helper'
import assert from 'node:assert'

export default class Heading extends Helper {
  _before(test) {
    this.title = test.title
  }

  async seeHeading(text) {
    assert.strictEqual(await this.helpers.Playwright.grabTextFrom('h1'), text)
    return this.title
  }
}
