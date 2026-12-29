import BloodBrowser from './BloodBrowser.js'

class Playwright extends BloodBrowser {
  constructor(config) {
    super(BloodBrowser.seconds(config, { waitForTimeout: 1000, waitForAction: 100, getPageTimeout: 30000 }))
  }

  async usePlaywrightTo(description, fn) {
    this.debugSection('Playwright', description)
    return fn(this)
  }
}

export default Playwright
