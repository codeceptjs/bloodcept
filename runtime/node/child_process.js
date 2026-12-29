const { sys, info } = internal
const EventEmitter = require('events')
const os = require('os')
const signalName = number => Object.keys(os.constants.signals).find(name => os.constants.signals[name] === number) || null

// Every child runs to its end before the next line of the script: enough for commands, not for servers.
const run = (program, args, options) => {
  const env = options.env || process.env
  const stdio = [options.stdio].flat()
  const inherit = stdio[0] === 'inherit' && (stdio.length === 1 || stdio[1] === 'inherit')
  if (options.input !== undefined && options.input !== null) throw new Error('bloodcept cannot send input to a child process: ' + program)
  let answer
  try {
    answer = sys.exec(JSON.stringify({
      program, args: args.map(String), cwd: options.cwd ? String(options.cwd instanceof URL ? require('url').fileURLToPath(options.cwd) : options.cwd) : process.cwd(),
      env: Object.keys(env).filter(k => env[k] !== undefined).map(k => k + '=' + env[k]), timeout: options.timeout || 0, inherit,
    }))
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
class ChildProcess extends EventEmitter {}
const spawn = (program, args, options) => {
  ;[args, options] = split(args, options)
  const { Readable, Writable } = require('stream')
  const child = new ChildProcess()
  const stdio = [options.stdio].flat()
  const piped = i => !['inherit', 'ignore'].includes(stdio.length > 1 ? stdio[i] : stdio[0])
  Object.assign(child, {
    pid: undefined, exitCode: null, signalCode: null, killed: false, connected: false, spawnfile: program, spawnargs: [program, ...args],
    stdin: piped(0) ? new Writable({ write(chunk, encoding, done) { done() } }) : null,
    stdout: piped(1) ? new Readable({ read() {} }) : null,
    stderr: piped(2) ? new Readable({ read() {} }) : null,
    kill: () => false, ref() {}, unref() {}, disconnect() {}, send: () => false,
  })
  internal.timerApi.setImmediate(() => {
    const result = spawnSync(program, args, { ...options, encoding: undefined })
    if (result.error) {
      result.error.message = result.error.message.replace('spawnSync', 'spawn')
      child.emit('error', result.error)
      for (const s of [child.stdout, child.stderr]) if (s) s.push(null)
      child.emit('close', -2, null)
      return
    }
    child.pid = info.pid + 1
    child.emit('spawn')
    let open = 0
    const ended = () => { if (--open === 0) child.emit('close', child.exitCode, child.signalCode) }
    for (const name of ['stdout', 'stderr']) {
      if (!child[name]) continue
      open++
      child[name].once('close', ended)
      if (result[name].length) child[name].push(result[name])
      child[name].push(null)
      child[name].resume()
    }
    child.exitCode = result.status
    child.signalCode = result.signal
    child.emit('exit', result.status, result.signal)
    if (!open) child.emit('close', result.status, result.signal)
  })
  return child
}
const execFile = (program, args, options, done) => {
  if (typeof args === 'function') [args, options, done] = [[], {}, args]
  else if (typeof options === 'function') [options, done] = [Array.isArray(args) ? {} : args, options]
  if (!Array.isArray(args)) args = []
  options = options || {}
  const child = new ChildProcess()
  internal.timerApi.setImmediate(() => {
    const result = spawnSync(program, args, { encoding: 'utf8', ...options, stdio: 'pipe' })
    let error = result.error || null
    if (!error && result.status !== 0) error = Object.assign(new Error('Command failed: ' + [program, ...args].join(' ') + '\n' + result.stderr), { code: result.status, killed: false, signal: result.signal, cmd: [program, ...args].join(' ') })
    if (done) done(error, result.stdout || '', result.stderr || '')
    child.emit('exit', result.status, result.signal)
    child.emit('close', result.status, result.signal)
  })
  return child
}
const exec = (command, options, done) => {
  if (typeof options === 'function') [options, done] = [{}, options]
  return execFile(shellOf(options || {}), ['-c', command], { ...options, shell: false }, done && ((err, stdout, stderr) => { if (err) err.cmd = command; done(err, stdout, stderr) }))
}
const promised = Symbol.for('nodejs.util.promisify.custom')
const both = fn => (...args) => new Promise((resolve, reject) => fn(...args, (err, stdout, stderr) => (err ? reject(Object.assign(err, { stdout, stderr })) : resolve({ stdout, stderr }))))
Object.defineProperty(exec, promised, { value: both(exec) })
Object.defineProperty(execFile, promised, { value: both(execFile) })
module.exports = { ChildProcess, spawnSync, execSync, execFileSync, spawn, exec, execFile, fork() { throw new Error('child_process.fork is not supported by bloodcept') } }
