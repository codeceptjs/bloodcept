import BloodBrowser from './BloodBrowser.js'

class Lightpanda extends BloodBrowser {
  constructor(config) {
    const { endpoint, ...rest } = config
    super(rest)
  }
}

export default Lightpanda
