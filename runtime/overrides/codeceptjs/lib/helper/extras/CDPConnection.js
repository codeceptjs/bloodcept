import { cdp } from 'bloodcept:host'
import debugModule from 'debug'

const debug = debugModule('codeceptjs:cdp')

class CDPConnection {
  constructor(endpoint, options = {}) {
    this.endpoint = endpoint
    this.timeout = options.timeout || 10000
    this.open = false
    this.lastId = 0
    this.pending = new Map()
    this.listeners = new Map()
    this.totals = {}
  }

  async connect() {
    this.open = true
    cdp.onmessage = msg => this._onMessage(msg)
    return this
  }

  get isConnected() {
    return this.open
  }

  send(method, params = {}, sessionId = undefined) {
    if (!this.open) return Promise.reject(new Error(`CDP connection is not open (sending ${method})`))
    const id = ++this.lastId
    const message = { id, method, params }
    if (sessionId) message.sessionId = sessionId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP command ${method} timed out after ${this.timeout}ms`))
      }, this.timeout)
      this.pending.set(id, { resolve, reject, timer, method, started: Date.now() })
      cdp.send(JSON.stringify(message))
    })
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, [])
    this.listeners.get(method).push(fn)
  }

  _onMessage(msg) {
    const call = msg.id && this.pending.get(msg.id)
    if (call) {
      clearTimeout(call.timer)
      this.pending.delete(msg.id)
      const ms = Date.now() - call.started
      this.totals[call.method] = (this.totals[call.method] || 0) + ms
      debug(`${call.method} ${ms}ms`)
      if (msg.error) call.reject(new Error(msg.error.message))
      else call.resolve(msg.result)
      return
    }
    for (const fn of this.listeners.get(msg.method) || []) {
      try {
        fn(msg.params, msg.sessionId)
      } catch (err) {
        debug(err)
      }
    }
  }

  async close() {
    debug('total time per method', this.totals)
    this.open = false
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer)
      reject(new Error('CDP connection closed'))
    }
    this.pending.clear()
  }
}

export default CDPConnection
