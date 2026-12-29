const { http: wire } = internal
const { Readable, Writable } = require('stream')
const EventEmitter = require('events')
const REASONS = { 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 301: 'Moved Permanently', 302: 'Found', 304: 'Not Modified', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict', 422: 'Unprocessable Entity', 429: 'Too Many Requests', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout' }

class Agent extends EventEmitter {
  constructor(options = {}) {
    super()
    this.options = options
    this.sockets = {}
    this.requests = {}
    this.freeSockets = {}
    this.maxSockets = Infinity
  }
  destroy() {}
}
class IncomingMessage extends Readable {
  constructor(head, body) {
    super({ read() {} })
    this.statusCode = head.status
    this.statusMessage = head.statusText || REASONS[head.status] || ''
    this.httpVersion = '1.1'
    this.headers = {}
    this.rawHeaders = []
    this.trailers = {}
    this.complete = true
    this.socket = { remoteAddress: '', setTimeout() {}, destroy() {}, on() {}, once() {}, removeListener() {} }
    for (const [name, value] of head.headers) {
      const key = name.toLowerCase()
      this.rawHeaders.push(name, value)
      if (key === 'set-cookie') (this.headers[key] = this.headers[key] || []).push(value)
      else this.headers[key] = key in this.headers ? this.headers[key] + ', ' + value : value
    }
    // The body has already been decoded.
    delete this.headers['content-encoding']
    if (body && body.length) this.push(Buffer.from(body.buffer, body.byteOffset, body.length))
    this.push(null)
  }
  setTimeout() { return this }
}
class ClientRequest extends Writable {
  constructor(protocol, options, done) {
    const parts = []
    super({
      write(chunk, encoding, next) { parts.push(typeof chunk === 'string' ? Buffer.from(chunk, encoding) : chunk); next() },
      final: next => { this._go(Buffer.concat(parts)); next() },
      autoDestroy: false,
    })
    const host = options.hostname || options.host || 'localhost'
    const port = options.port || (String(host).match(/:(\d+)$/) || [])[1]
    this.protocol = options.protocol || protocol
    this.method = (options.method || 'GET').toUpperCase()
    this.path = options.path || '/'
    this.host = String(host).replace(/:\d+$/, '')
    this.address = this.protocol + '//' + (this.host.includes(':') && !this.host.startsWith('[') ? '[' + this.host + ']' : this.host) + (port ? ':' + port : '') + this.path
    this.list = new Map()
    this.timeout = options.timeout || 0
    this.aborted = false
    this.reusedSocket = false
    const { headers } = options
    if (Array.isArray(headers)) for (let i = 0; i < headers.length; i += 2) this.setHeader(headers[i], headers[i + 1])
    else for (const name in headers) if (headers[name] !== undefined) this.setHeader(name, headers[name])
    if (options.auth && !this.hasHeader('authorization')) this.setHeader('Authorization', 'Basic ' + Buffer.from(options.auth).toString('base64'))
    if (done) this.once('response', done)
    if (options.signal) options.signal.addEventListener('abort', () => this.destroy(Object.assign(new Error('The operation was aborted'), { name: 'AbortError', code: 'ABORT_ERR' })), { once: true })
    process.nextTick(() => this.emit('socket', Object.assign(new EventEmitter(), { setTimeout() {}, setNoDelay() {}, setKeepAlive() {}, ref() {}, unref() {}, destroy() {}, connecting: false, encrypted: this.protocol === 'https:' })))
  }
  setHeader(name, value) { this.list.set(String(name).toLowerCase(), [name, value]); return this }
  getHeader(name) { const h = this.list.get(String(name).toLowerCase()); return h && h[1] }
  hasHeader(name) { return this.list.has(String(name).toLowerCase()) }
  removeHeader(name) { this.list.delete(String(name).toLowerCase()) }
  getHeaders() { return Object.fromEntries([...this.list].map(([key, [, value]]) => [key, value])) }
  getHeaderNames() { return [...this.list.keys()] }
  flushHeaders() {}
  setNoDelay() {}
  setSocketKeepAlive() {}
  setTimeout(ms, done) {
    this.timeout = ms
    if (done) this.once('timeout', done)
    return this
  }
  abort() {
    this.aborted = true
    this.destroy(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }))
  }
  _destroy(err, next) {
    if (this.call) wire.abort(this.call)
    if (this.timer) clearTimeout(this.timer)
    next(err)
  }
  _go(body) {
    const skip = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'accept-encoding'])
    const headers = []
    for (const [key, [name, value]] of this.list) if (!skip.has(key)) for (const one of [value].flat()) headers.push([String(name), String(one)])
    if (this.timeout) this.timer = setTimeout(() => this.emit('timeout'), this.timeout)
    this.call = wire.start({ url: this.address, method: this.method, headers, redirect: 'manual', timeout: 0 }, body.length ? body : undefined, (error, head, bytes) => {
      this.call = 0
      if (this.timer) clearTimeout(this.timer)
      if (error !== undefined && error !== null) {
        this.destroy(failure(error, this.host))
        return
      }
      this.res = new IncomingMessage(head, bytes)
      this.res.req = this
      this.res.url = head.url
      this.res.once('close', () => this.destroy())
      if (!this.emit('response', this.res)) this.res.resume()
    })
  }
}
const failure = (text, host) => {
  const code = /refused/i.test(text) ? 'ECONNREFUSED' : /resolve|not found|name|Dns/i.test(text) ? 'ENOTFOUND' : /time/i.test(text) ? 'ETIMEDOUT' : /reset|closed/i.test(text) ? 'ECONNRESET' : 'ECONNABORTED'
  return Object.assign(new Error((code === 'ENOTFOUND' ? 'getaddrinfo ' : 'connect ') + code + ' ' + host + (code === 'ECONNABORTED' ? ' (' + text + ')' : '')), { code, errno: code, syscall: code === 'ENOTFOUND' ? 'getaddrinfo' : 'connect', hostname: host })
}
const make = protocol => {
  const request = (url, options, done) => {
    if (typeof url === 'string') url = new URL(url)
    if (url instanceof URL) url = require('url').urlToHttpOptions(url)
    else [url, options, done] = [{}, url, options]
    if (typeof options === 'function') [options, done] = [{}, options]
    return new ClientRequest(protocol, { ...url, ...options }, done)
  }
  const get = (...args) => {
    const req = request(...args)
    req.end()
    return req
  }
  return {
    request, get, Agent, ClientRequest, IncomingMessage, OutgoingMessage: ClientRequest, ServerResponse: Writable, Server: EventEmitter, globalAgent: new Agent(), STATUS_CODES: REASONS, maxHeaderSize: 16384,
    METHODS: ['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT'], createServer() { throw new Error('http.createServer is not supported by bloodcept') }, validateHeaderName() {}, validateHeaderValue() {},
  }
}
module.exports = make('http:')
Object.defineProperty(module.exports, '_make', { value: make })
Object.defineProperty(module.exports, '_failure', { value: failure })
