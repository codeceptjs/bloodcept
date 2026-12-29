import BloodBrowser from './BloodBrowser.js'

class Moli extends BloodBrowser {
  constructor(config) {
    const { endpoint, ...rest } = config
    super(rest)
  }
}

export default Moli
