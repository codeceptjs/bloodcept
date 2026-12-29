const { blood, sys, info, timers } = internal
const machine = require('bloodcept:machine')
const EventEmitter = require('events')

const started = blood.now()
const pkgVersion = 'v22.12.0'

class Output extends EventEmitter {
  constructor(fd) {
    super()
    this.fd = fd
    this.isTTY = info.tty[fd] || undefined
    this.writable = true
    this.writableLength = 0
    this.writableHighWaterMark = 16384
    if (this.isTTY) {
      this.columns = +info.env.COLUMNS || 80
      this.rows = +info.env.LINES || 24
    }
  }
  write(data, encoding, done) {
    if (typeof encoding === 'function') done = encoding
    sys.out(this.fd, typeof data === 'string' && encoding && typeof encoding === 'string' && !/^utf-?8$/i.test(encoding) ? Buffer.from(data, encoding) : data)
    if (done) queueMicrotask(done)
    return true
  }
  end(data, encoding, done) {
    if (typeof data === 'function') return this.end(undefined, undefined, data)
    if (data !== undefined && data !== null) this.write(data, encoding)
    if (typeof encoding === 'function') done = encoding
    if (done) queueMicrotask(done)
    return this
  }
  cork() {}
  uncork() {}
  ref() { return this }
  unref() { return this }
  destroy() { return this }
  getWindowSize() { return [this.columns, this.rows] }
  getColorDepth() { return !this.isTTY || info.env.NO_COLOR ? 1 : /truecolor|24bit/.test(info.env.COLORTERM || '') ? 24 : /256/.test(info.env.TERM || '') ? 8 : 4 }
  hasColors(count = 16) { return 2 ** this.getColorDepth() >= (typeof count === 'number' ? count : 16) }
  _escape(text, done) {
    this.write(text)
    if (done) queueMicrotask(done)
    return true
  }
  cursorTo(x, y, done) { return this._escape(typeof y === 'number' ? '\x1b[' + (y + 1) + ';' + (x + 1) + 'H' : '\x1b[' + (x + 1) + 'G', typeof y === 'function' ? y : done) }
  moveCursor(dx, dy, done) {
    const across = dx < 0 ? '\x1b[' + -dx + 'D' : dx > 0 ? '\x1b[' + dx + 'C' : ''
    return this._escape(across + (dy < 0 ? '\x1b[' + -dy + 'A' : dy > 0 ? '\x1b[' + dy + 'B' : ''), done)
  }
  clearLine(dir, done) { return this._escape(dir < 0 ? '\x1b[1K' : dir > 0 ? '\x1b[0K' : '\x1b[2K', done) }
  clearScreenDown(done) { return this._escape('\x1b[0J', done) }
}

class Input extends EventEmitter {
  constructor() {
    super()
    this.fd = 0
    this.isTTY = info.tty[0] || undefined
    this.readable = true
    this.isRaw = false
  }
  setRawMode(on) { this.isRaw = on; return this }
  setEncoding() { return this }
  resume() { return this }
  pause() { return this }
  isPaused() { return true }
  read() { return null }
  ref() { return this }
  unref() { return this }
  destroy() { return this }
  pipe(to) { return to }
  unpipe() { return this }
}

class Process extends EventEmitter {}
const process = new Process()
Object.defineProperty(process, Symbol.toStringTag, { value: 'process', configurable: true })
delete process.domain

const hrtime = before => {
  const ns = BigInt(Math.round(blood.now() * 1e6))
  let s = Number(ns / 1000000000n)
  let n = Number(ns % 1000000000n)
  if (before) {
    s -= before[0]
    n -= before[1]
    if (n < 0) {
      s--
      n += 1e9
    }
  }
  return [s, n]
}
hrtime.bigint = () => BigInt(Math.round(blood.now() * 1e6))

let cwd = info.cwd
let mask = 0o22
Object.assign(process, {
  title: 'bloodcept',
  version: pkgVersion,
  versions: { node: pkgVersion.slice(1), blood: '0.0.21', bloodcept: machine.version, modules: '127' },
  release: { name: 'node', lts: 'Jod' },
  arch: machine.arch,
  platform: info.platform,
  pid: info.pid,
  ppid: 0,
  execPath: info.exe,
  execArgv: [],
  argv0: 'bloodcept',
  argv: [info.exe, internal.ROOT + '/node_modules/codeceptjs/bin/codecept.js', ...info.args],
  config: { variables: {}, target_defaults: {} },
  features: {},
  exitCode: undefined,
  debugPort: 9229,
  allowedNodeEnvironmentFlags: new Set(),
  env: new Proxy({ ...info.env }, { set(target, key, value) { target[key] = typeof key === 'symbol' ? value : String(value); return true } }),
  stdout: new Output(1),
  stderr: new Output(2),
  stdin: new Input(),
  cwd: () => cwd,
  chdir(dir) {
    const to = sys.realpath(require('path').resolve(cwd, String(dir)))
    cwd = to
    info.cwd = to
  },
  umask(next) {
    const old = mask
    if (next !== undefined) mask = typeof next === 'string' ? parseInt(next, 8) : next
    return old
  },
  exit(code) { internal.leave(code) },
  reallyExit(code) { internal.leave(code) },
  abort() { internal.leave(134) },
  kill(pid, signal = 'SIGTERM') {
    const number = typeof signal === 'number' ? signal : require('os').constants.signals[signal]
    if (number === undefined) throw Object.assign(new TypeError('Unknown signal: ' + signal), { code: 'ERR_UNKNOWN_SIGNAL' })
    try {
      sys.kill(pid, number)
    } catch (err) {
      throw Object.assign(new Error('kill ' + err.message), { code: err.message, syscall: 'kill', errno: err.message === 'ESRCH' ? -3 : -1 })
    }
    return true
  },
  nextTick(fn, ...args) { queueMicrotask(args.length ? () => fn(...args) : fn) },
  hrtime,
  uptime: () => (blood.now() - started) / 1000,
  memoryUsage: Object.assign(() => {
    const heapUsed = blood.memory()
    return { rss: heapUsed, heapTotal: heapUsed, heapUsed, external: 0, arrayBuffers: 0 }
  }, { rss: () => blood.memory() }),
  cpuUsage: () => ({ user: Math.round((blood.now() - started) * 1000), system: 0 }),
  resourceUsage: () => ({}),
  getuid: () => +(info.env.UID || 1000),
  geteuid: () => +(info.env.UID || 1000),
  getgid: () => 1000,
  getegid: () => 1000,
  getActiveResourcesInfo: () => timers.list.map(() => 'Timeout'),
  emitWarning(warning, options, code) {
    const type = (options && typeof options === 'object' ? options.type : options) || 'Warning'
    const err = warning instanceof Error ? warning : Object.assign(new Error(warning), { name: type })
    if (options && typeof options === 'object' && options.code) code = options.code
    if (code) err.code = code
    process.nextTick(() => {
      if (process.listenerCount('warning')) process.emit('warning', err)
      else if (type !== 'DeprecationWarning' || !process.noDeprecation) process.stderr.write('(bloodcept:' + process.pid + ') ' + (err.code ? '[' + err.code + '] ' : '') + err.name + ': ' + err.message + '\n')
    })
  },
  binding(name) { throw new Error('No such module: ' + name) },
  setUncaughtExceptionCaptureCallback() {},
  hasUncaughtExceptionCaptureCallback: () => false,
  setSourceMapsEnabled() {},
  getBuiltinModule: name => (internal.Module.isBuiltin(name) ? require(name.replace(/^node:/, '')) : undefined),
  report: { getReport: () => ({ header: {} }) },
})
module.exports = process
