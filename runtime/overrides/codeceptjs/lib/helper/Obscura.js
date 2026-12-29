import BloodBrowser from './BloodBrowser.js'

class Obscura extends BloodBrowser {
  constructor(config) {
    const { endpoint, ...rest } = config
    super(rest)
  }
}

export default Obscura
