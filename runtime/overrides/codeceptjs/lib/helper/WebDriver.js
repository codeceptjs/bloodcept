import BloodBrowser from './BloodBrowser.js'

class WebDriver extends BloodBrowser {
  constructor(config) {
    super(BloodBrowser.seconds(config, { waitForTimeout: 1000, waitForAction: 100, getPageTimeout: 30000 }))
  }

  async useWebDriverTo(description) {
    throw new Error(`WebDriver's own API is not available in bloodcept ("${description}"): the browser inside it is driven over DevTools`)
  }
}

export default WebDriver
