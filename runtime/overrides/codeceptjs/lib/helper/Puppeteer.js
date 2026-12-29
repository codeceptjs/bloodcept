import BloodBrowser from './BloodBrowser.js'

class Puppeteer extends BloodBrowser {
  constructor(config) {
    super(BloodBrowser.seconds(config, { waitForTimeout: 1000, waitForAction: 100, getPageTimeout: 30000 }))
  }

  async clickLink(locator, context = null) {
    return this.click(locator, context)
  }

  async usePuppeteerTo(description) {
    throw new Error(`Puppeteer's own API is not available in bloodcept ("${description}"): the browser inside it is driven over DevTools`)
  }
}

export default Puppeteer
