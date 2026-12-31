const { sys, timerApi } = internal
const EventEmitter = require('events')
const os = require('os')
const signalName = number => Object.keys(os.constants.signals).find(name => os.constants.signals[name] === number) || null

const command = (program, args, options) => {
  const env = options.env || process.env
  return {
    program, args: args.map(String), cwd: options.cwd ? String(options.cwd instanceof URL ? require('url').fileURLToPath(options.cwd) : options.cwd) : process.cwd(),
    env: Object.keys(env).filter(k => env[k] !== undefined).map(k => k + '=' + env[k]),
  }
}
const run = (program, args, options) => {
  const stdio = [options.stdio].flat()
  const inherit = stdio[0] === 'inherit' && (stdio.length === 1 || stdio[1] === 'inherit')
  if (options.input !== undefined && options.input !== null) throw new Error('bloodcept cannot send input to a child process: ' + program)
  let answer
  try {
    answer = sys.exec(JSON.stringify({ ...command(program, args, options), timeout: options.timeout || 0, inherit }))
  } catch (err) {
    const code = err.message
    const error = Object.assign(new Error('spawnSync ' + program + ' ' + code), { errno: code === 'ENOENT' ? -2 : -1, code, syscall: 'spawnSync ' + program, path: program, spawnargs: args })
    return { pid: 0, status: null, signal: code === 'ETIMEDOUT' ? 'SIGTERM' : null, error, stdout: null, stderr: null, output: null }
  }
  const [status, signal, out, err] = answer
  const text = bytes => {
    const buffer = Buffer.from(bytes.buffer)
    return options.encoding && options.encoding !== 'buffer' ? buffer.toString(options.encoding) : buffer
  }
  const stdout = text(out)
  const stderr = text(err)
  return { pid: 0, status, signal: signal ? signalName(signal) : null, stdout, stderr, output: [null, stdout, stderr] }
}
const shellOf = options => (typeof options.shell === 'string' ? options.shell : '/bin/sh')
const split = (args, options) => (Array.isArray(args) ? [args, options || {}] : [[], args || {}])
const spawnSync = (program, args, options) => {
  ;[args, options] = split(args, options)
  if (options.shell) return run(shellOf(options), ['-c', [program, ...args].join(' ')], options)
  return run(program, args, options)
}
const checked = (result, what, args) => {
  if (result.error) throw Object.assign(result.error, { ...result, error: undefined })
  if (result.status !== 0) {
    const said = result.stderr && result.stderr.length ? '\n' + result.stderr : ''
    throw Object.assign(new Error('Command failed: ' + what + said), result, { cmd: what })
  }
  return result.stdout
}
const passErrors = (options, result) => {
  if (options.stdio === undefined && result.stderr && result.stderr.length) process.stderr.write(result.stderr)
  return result
}
const execSync = (command, options = {}) => checked(passErrors(options, run(shellOf(options), ['-c', command], options)), command)
const execFileSync = (program, args, options) => {
  ;[args, options] = split(args, options)
  return checked(passErrors(options, spawnSync(program, args, options)), [program, ...args].join(' '))
}

class ChildProcess extends EventEmitter {
  constructor(program, args) {
    super()
    Object.assign(this, {
      pid: undefined, exitCode: null, signalCode: null, killed: false, connected: false, spawnfile: program, spawnargs: [program, ...args],
      stdin: null, stdout: null, stderr: null,
    })
    Object.defineProperty(this, 'watcher', { value: new Watcher(this) })
  }
  kill(signal = 'SIGTERM') {
    if (!this.pid || this.exitCode !== null || this.signalCode !== null) return false
    try {
      process.kill(this.pid, signal)
    } catch (err) {
      if (err.code === 'ESRCH') return false
      throw err
    }
    this.killed = true
    return true
  }
  ref() { this.watcher.hold(true) }
  unref() { this.watcher.hold(false) }
  disconnect() {}
  send() { return false }
}

// The engine starts a child and keeps what it writes in the pipe. It does not tell when there is something, so it is asked:
// at once after some news, then less and less often.
const LONGEST_WAIT = 50
class Watcher {
  constructor(child) {
    Object.assign(this, { child, wait: 1, held: true, ended: false, timer: null, full: new Set(), over: new Set() })
  }
  stream(name) {
    const { Readable } = require('stream')
    this.child[name] = new Readable({ read: () => { if (this.full.delete(name)) this.soon() } })
  }
  schedule() {
    this.timer = timerApi.setTimeout(() => this.look(), this.wait)
    if (!this.held) this.timer.unref()
  }
  soon() {
    this.wait = 1
    if (!this.timer) return
    timerApi.clearTimeout(this.timer)
    this.schedule()
  }
  hold(held) {
    this.held = held
    if (this.timer) this.timer[held ? 'ref' : 'unref']()
  }
  look() {
    const { child } = this
    // Nobody reads fast enough: what comes next stays in the pipe, and the child waits.
    const wanted = name => !child[name] || child[name].destroyed || !this.full.has(name)
    const [out, err, moreOut, moreErr, ended, status, signal] = sys.look(child.pid, wanted('stdout'), wanted('stderr'))
    this.wait = out.length || err.length ? 1 : Math.min(this.wait * 2, LONGEST_WAIT)
    this.timer = null
    if (!ended || moreOut || moreErr) this.schedule()
    for (const [name, bytes, more] of [['stdout', out, moreOut], ['stderr', err, moreErr]]) {
      const stream = child[name]
      if (!stream || stream.destroyed) continue
      if (bytes.length && !stream.push(Buffer.from(bytes.buffer))) this.full.add(name)
      if (!more && !this.over.has(name)) {
        this.over.add(name)
        stream.push(null)
      }
    }
    if (ended && !this.ended) this.end(status, signal ? signalName(signal) : null)
  }
  end(status, signal) {
    const { child } = this
    this.ended = true
    child.exitCode = status
    child.signalCode = signal
    if (child.stdin) child.stdin.destroy()
    const open = [child.stdout, child.stderr].filter(stream => stream && !stream.closed)
    let left = open.length
    const closed = () => child.emit('close', status, signal)
    for (const stream of open) stream.once('close', () => { if (--left === 0) closed() })
    try {
      child.emit('exit', status, signal)
    } finally {
      for (const stream of open) stream.resume()
      if (!left) process.nextTick(closed)
    }
  }
  input() {
    const { Writable } = require('stream')
    const { child } = this
    const write = (chunk, done) => {
      let taken
      try {
        taken = sys.feed(child.pid, chunk)
      } catch (err) {
        return done(Object.assign(new Error('write EPIPE'), { code: 'EPIPE', errno: -32, syscall: 'write' }))
      }
      if (taken === chunk.length) return done()
      timerApi.setTimeout(() => write(chunk.subarray(taken), done), taken ? 0 : 5)
    }
    child.stdin = new Writable({
      write: (chunk, encoding, done) => write(chunk, done),
      destroy: (err, done) => {
        try { sys.endFeed(child.pid) } catch {}
        done(err)
      },
    })
  }
}
const spawn = (program, args, options) => {
  ;[args, options] = split(args, options)
  const child = new ChildProcess(program, args)
  const mode = i => {
    const wanted = Array.isArray(options.stdio) ? options.stdio[i] : options.stdio
    if (wanted === i || wanted === [process.stdin, process.stdout, process.stderr][i]) return 'inherit'
    return wanted === 'inherit' || wanted === 'ignore' ? wanted : 'pipe'
  }
  const [stdin, stdout, stderr] = [mode(0), mode(1), mode(2)]
  for (const [name, how] of [['stdout', stdout], ['stderr', stderr]]) if (how === 'pipe') child.watcher.stream(name)
  if (stdin === 'pipe') child.watcher.input()
  const [file, list] = options.shell ? [shellOf(options), ['-c', [program, ...args].join(' ')]] : [program, args]
  try {
    child.pid = sys.start(JSON.stringify({ ...command(file, list, options), stdin, stdout, stderr, detached: !!options.detached }))
  } catch (err) {
    const code = err.message
    const error = Object.assign(new Error('spawn ' + file + ' ' + code), { errno: code === 'ENOENT' ? -2 : -1, code, syscall: 'spawn ' + file, path: file, spawnargs: list })
    process.nextTick(() => {
      for (const stream of [child.stdin, child.stdout, child.stderr]) if (stream) stream.destroy()
      try { child.emit('error', error) } finally { child.emit('close', error.errno, null) }
    })
    return child
  }
  child.watcher.schedule()
  process.nextTick(() => child.emit('spawn'))
  if (options.timeout > 0) {
    const late = timerApi.setTimeout(() => child.kill(options.killSignal), options.timeout)
    child.once('exit', () => timerApi.clearTimeout(late))
  }
  if (options.signal) {
    const { signal } = options
    const abort = () => { if (child.kill(options.killSignal)) child.emit('error', Object.assign(new Error('The operation was aborted', { cause: signal.reason }), { name: 'AbortError', code: 'ABORT_ERR' })) }
    if (signal.aborted) process.nextTick(abort)
    else {
      signal.addEventListener('abort', abort, { once: true })
      child.once('exit', () => signal.removeEventListener('abort', abort))
    }
  }
  return child
}
const execFile = (program, args, options, done) => {
  if (typeof args === 'function') [args, options, done] = [[], {}, args]
  else if (typeof options === 'function') [options, done] = [Array.isArray(args) ? {} : args, options]
  if (!Array.isArray(args)) args = []
  options = options || {}
  const child = spawn(program, args, { ...options, stdio: 'pipe' })
  const { encoding = 'utf8' } = options
  const said = { stdout: [], stderr: [] }
  for (const name in said) child[name].on('data', chunk => said[name].push(Buffer.from(chunk)))
  const text = name => {
    const all = Buffer.concat(said[name])
    return encoding && encoding !== 'buffer' ? all.toString(encoding) : all
  }
  const cmd = [program, ...args].join(' ')
  let failure = null
  child.on('error', err => { failure = err })
  child.once('close', (code, signal) => {
    if (!failure && (code !== 0 || signal)) failure = Object.assign(new Error('Command failed: ' + cmd + '\n' + text('stderr')), { code, killed: child.killed, signal })
    if (failure) failure.cmd = cmd
    if (done) done(failure, text('stdout'), text('stderr'))
  })
  return child
}
const exec = (command, options, done) => {
  if (typeof options === 'function') [options, done] = [{}, options]
  return execFile(command, [], { ...options, shell: (options && options.shell) || true }, done)
}
const promised = Symbol.for('nodejs.util.promisify.custom')
const both = fn => (...args) => {
  let child
  const promise = new Promise((resolve, reject) => { child = fn(...args, (err, stdout, stderr) => (err ? reject(Object.assign(err, { stdout, stderr })) : resolve({ stdout, stderr }))) })
  return Object.assign(promise, { child })
}
Object.defineProperty(exec, promised, { value: both(exec) })
Object.defineProperty(execFile, promised, { value: both(execFile) })
module.exports = { ChildProcess, spawnSync, execSync, execFileSync, spawn, exec, execFile, fork() { throw new Error('child_process.fork is not supported by bloodcept') } }
