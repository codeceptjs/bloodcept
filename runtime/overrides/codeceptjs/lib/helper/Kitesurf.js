import BloodBrowser from './BloodBrowser.js'

class Kitesurf extends BloodBrowser {
  constructor(config) {
    const { endpoint, ...rest } = config
    super(rest)
  }
}

export default Kitesurf
