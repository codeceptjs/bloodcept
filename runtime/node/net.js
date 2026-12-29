const EventEmitter = require('events')
const fail = what => { throw new Error('net.' + what + ' is not supported by bloodcept') }
const V4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$/
const isIPv4 = text => V4.test(text)
const isIPv6 = text => { try { return String(text).includes(':') && !!new URL('http://[' + text + ']/') } catch { return false } }
class Socket extends EventEmitter {
  setTimeout() { return this }
  setNoDelay() { return this }
  setKeepAlive() { return this }
  ref() { return this }
  unref() { return this }
  end() { return this }
  destroy() { return this }
  connect() {
    internal.timerApi.setImmediate(() => this.emit('error', Object.assign(new Error('net.Socket is not supported by bloodcept'), { code: 'ECONNREFUSED' })))
    return this
  }
}
module.exports = { getDefaultAutoSelectFamily: () => true, setDefaultAutoSelectFamily() {}, getDefaultAutoSelectFamilyAttemptTimeout: () => 250, setDefaultAutoSelectFamilyAttemptTimeout() {}, isIP: text => (isIPv4(text) ? 4 : isIPv6(text) ? 6 : 0), isIPv4, isIPv6, Socket, Stream: Socket, Server: EventEmitter, connect: () => new Socket().connect(), createConnection: () => new Socket().connect(), createServer: () => fail('createServer') }
