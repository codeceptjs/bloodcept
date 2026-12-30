import { visits } from './shared.js'

export default {
  visit(): void {
    visits.push('second')
  },
}
