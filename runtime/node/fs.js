const { sys, archive, normalize, kinds } = internal
const path = require('path')
const { fs: constants } = require('bloodcept:machine')
const process = require('process')

const REASONS = {
  ENOENT: [-2, 'no such file or directory'], EACCES: [-13, 'permission denied'], EEXIST: [-17, 'file already exists'], ENOTDIR: [-20, 'not a directory'],
  EISDIR: [-21, 'illegal operation on a directory'], EINVAL: [-22, 'invalid argument'], ENOTEMPTY: [-39, 'directory not empty'], EROFS: [-30, 'read-only file system'],
  EBADF: [-9, 'bad file descriptor'], EPIPE: [-32, 'broken pipe'], EPERM: [-1, 'operation not permitted'], EIO: [-5, 'i/o error'],
}
const failure = (code, syscall, file, dest) => {
  const [errno, text] = REASONS[code] || [-1, code]
  const err = new Error(code + ': ' + text + ', ' + syscall + (file === undefined ? '' : " '" + file + "'") + (dest === undefined ? '' : " -> '" + dest + "'"))
  return Object.assign(err, { errno, code, syscall }, file === undefined ? {} : { path: file }, dest === undefined ? {} : { dest })
}
const ask = (syscall, file, fn, dest) => {
  try {
    return fn()
  } catch (err) {
    if (err instanceof TypeError && /^E[A-Z0-9]+$/.test(err.message)) throw failure(err.message, syscall, file, dest)
    throw err
  }
}
const at = file => {
  if (typeof file === 'object' && file !== null) {
    if (file instanceof URL) file = require('url').fileURLToPath(file)
    else if (file instanceof Uint8Array) file = internal.blood.utf8(file)
  }
  if (typeof file !== 'string') {
    throw Object.assign(new TypeError('The "path" argument must be of type string or an instance of Buffer or URL. Received ' + require('util').inspect(file)), { code: 'ERR_INVALID_ARG_TYPE' })
  }
  return file.startsWith('/') ? normalize(file) : path.resolve(process.cwd(), file)
}
const encodingOf = options => (typeof options === 'string' ? options : (options && options.encoding) || null)
const isText = encoding => /^utf-?8$/i.test(encoding)

class Stats {
  constructor([kind, size, mtimeMs, ctimeMs, mode, ino, dev]) {
    const bits = [0, 0o100000, 0o040000, 0o120000, 0][kind]
    Object.assign(this, { dev, mode: bits | (mode & 0o7777), nlink: 1, uid: process.getuid(), gid: process.getgid(), rdev: 0, blksize: 4096, ino, size, blocks: Math.ceil(size / 512), atimeMs: mtimeMs, mtimeMs, ctimeMs, birthtimeMs: ctimeMs })
    Object.defineProperty(this, 'kind', { value: kind })
  }
  get atime() { return new Date(this.atimeMs) }
  get mtime() { return new Date(this.mtimeMs) }
  get ctime() { return new Date(this.ctimeMs) }
  get birthtime() { return new Date(this.birthtimeMs) }
  isFile() { return this.kind === 1 }
  isDirectory() { return this.kind === 2 }
  isSymbolicLink() { return this.kind === 3 }
  isFIFO() { return false }
  isSocket() { return false }
  isBlockDevice() { return false }
  isCharacterDevice() { return false }
}
class Dirent {
  constructor(name, parentPath, kind) {
    this.name = name
    this.parentPath = parentPath
    this.path = parentPath
    Object.defineProperty(this, 'kind', { value: kind })
  }
}
for (const name of ['isFile', 'isDirectory', 'isSymbolicLink', 'isFIFO', 'isSocket', 'isBlockDevice', 'isCharacterDevice']) Dirent.prototype[name] = Stats.prototype[name]

const raw = (file, follow) => {
  if (archive.has(file)) {
    const kind = archive.kind(file)
    return kind ? [kind, kind === 1 ? archive.bytes(file).length : 0, 0, 0, 0o644, 0, 0] : null
  }
  return ask(follow ? 'stat' : 'lstat', file, () => sys.stat(file, follow))
}
const writable = (file, syscall) => {
  if (archive.has(file)) throw failure('EROFS', syscall, file)
  return file
}

const files = new Map()
let nextFd = 100
const opened = (fd, syscall) => {
  const f = files.get(fd)
  if (!f) throw failure('EBADF', syscall)
  return f
}

const fs = {
  Stats, Dirent,
  constants,
  readFileSync(file, options) {
    const encoding = encodingOf(options)
    if (typeof file === 'number') {
      const all = fs.readFileSync(opened(file, 'read').path)
      return encoding ? all.toString(encoding) : all
    }
    file = at(file)
    if (archive.has(file)) {
      if (archive.kind(file) !== 1) throw failure(archive.kind(file) ? 'EISDIR' : 'ENOENT', 'open', file)
      return isText(encoding) ? archive.text(file) : encoding ? Buffer.from(archive.bytes(file)).toString(encoding) : Buffer.from(archive.bytes(file).buffer)
    }
    if (isText(encoding)) return ask('open', file, () => sys.readText(file))
    const bytes = Buffer.from(ask('open', file, () => sys.readBytes(file)).buffer)
    return encoding ? bytes.toString(encoding) : bytes
  },
  writeFileSync(file, data, options) {
    if (typeof file === 'number') return void fs.writeSync(file, data)
    file = writable(at(file), 'open')
    const flag = (options && options.flag) || 'w'
    if (flag.includes('x') && fs.existsSync(file)) throw failure('EEXIST', 'open', file)
    const encoding = encodingOf(options)
    if (typeof data === 'string' && encoding && !isText(encoding)) data = Buffer.from(data, encoding)
    ask('open', file, () => sys.write(file, data, flag.startsWith('a')))
    if (options && options.mode) fs.chmodSync(file, options.mode)
  },
  appendFileSync(file, data, options) { fs.writeFileSync(file, data, { ...(typeof options === 'string' ? { encoding: options } : options), flag: 'a' }) },
  existsSync(file) {
    try {
      return !!raw(at(file), true)
    } catch {
      return false
    }
  },
  accessSync(file, mode = 0) {
    file = at(file)
    const s = raw(file, true)
    if (!s) throw failure('ENOENT', 'access', file)
    if (mode & 1 && s[0] === 1 && !(s[4] & 0o111)) throw failure('EACCES', 'access', file)
  },
  statSync(file, options) {
    file = at(file)
    const s = raw(file, true)
    if (s) return new Stats(s)
    if (options && options.throwIfNoEntry === false) return undefined
    throw failure('ENOENT', 'stat', file)
  },
  lstatSync(file, options) {
    file = at(file)
    const s = raw(file, false)
    if (s) return new Stats(s)
    if (options && options.throwIfNoEntry === false) return undefined
    throw failure('ENOENT', 'lstat', file)
  },
  fstatSync(fd) { return fd < 3 ? new Stats([4, 0, 0, 0, 0o620, 0, 0]) : fs.statSync(opened(fd, 'fstat').path) },
  readdirSync(dir, options) {
    dir = at(dir)
    let list
    if (archive.has(dir)) {
      if (archive.kind(dir) !== 2) throw failure(archive.kind(dir) ? 'ENOTDIR' : 'ENOENT', 'scandir', dir)
      list = [...archive.dirs.get(dir)].flat()
    } else list = ask('scandir', dir, () => sys.list(dir))
    const out = []
    for (let i = 0; i < list.length; i += 2) out.push(new Dirent(list[i], dir, list[i + 1]))
    out.sort((a, b) => (a.name < b.name ? -1 : 1))
    if (options && options.recursive) {
      for (const e of [...out]) {
        if (e.kind !== 2) continue
        for (const below of fs.readdirSync(dir + '/' + e.name, { recursive: true, withFileTypes: true })) out.push(below)
      }
    }
    if (options && options.withFileTypes) return out
    return out.map(e => (e.parentPath === dir ? e.name : e.parentPath.slice(dir.length + 1) + '/' + e.name))
  },
  mkdirSync(dir, options) {
    dir = writable(at(dir), 'mkdir')
    const recursive = !!(options && options.recursive)
    if (recursive && fs.existsSync(dir)) {
      if (fs.statSync(dir).isDirectory()) return undefined
      throw failure('EEXIST', 'mkdir', dir)
    }
    ask('mkdir', dir, () => sys.mkdir(dir, recursive))
    return recursive ? dir : undefined
  },
  mkdtempSync(prefix) {
    const dir = at(prefix + Math.random().toString(36).slice(2, 8).padEnd(6, 'x'))
    fs.mkdirSync(dir)
    return dir
  },
  unlinkSync(file) {
    file = writable(at(file), 'unlink')
    ask('unlink', file, () => sys.remove(file))
    kinds.delete(file)
  },
  rmdirSync(dir, options) {
    dir = writable(at(dir), 'rmdir')
    if (options && options.recursive) return fs.rmSync(dir, { recursive: true })
    const s = raw(dir, false)
    if (s && s[0] !== 2) throw failure('ENOTDIR', 'rmdir', dir)
    ask('rmdir', dir, () => sys.remove(dir))
  },
  rmSync(file, options = {}) {
    file = writable(at(file), 'rm')
    const s = raw(file, false)
    if (!s) {
      if (options.force) return
      throw failure('ENOENT', 'rm', file)
    }
    if (s[0] === 2 && !options.recursive) throw Object.assign(new Error('Path is a directory: rm returned EISDIR (is a directory) ' + file), { code: 'ERR_FS_EISDIR' })
    ask('rm', file, () => (s[0] === 2 ? sys.removeTree(file) : sys.remove(file)))
    kinds.clear()
  },
  renameSync(from, to) {
    from = writable(at(from), 'rename')
    to = writable(at(to), 'rename')
    ask('rename', from, () => sys.rename(from, to), to)
    kinds.clear()
  },
  copyFileSync(from, to, mode) {
    from = at(from)
    to = writable(at(to), 'copyfile')
    if (mode & 1 && fs.existsSync(to)) throw failure('EEXIST', 'copyfile', from, to)
    if (archive.has(from)) return fs.writeFileSync(to, fs.readFileSync(from))
    ask('copyfile', from, () => sys.copy(from, to), to)
  },
  cpSync(from, to, options = {}) {
    from = at(from)
    to = at(to)
    if (options.filter && !options.filter(from, to)) return
    if (fs.statSync(from).isDirectory()) {
      if (!options.recursive) throw Object.assign(new Error('Recursive option not enabled, cannot copy a directory: ' + from), { code: 'ERR_FS_EISDIR' })
      fs.mkdirSync(to, { recursive: true })
      for (const name of fs.readdirSync(from)) fs.cpSync(from + '/' + name, to + '/' + name, options)
    } else {
      fs.mkdirSync(path.dirname(to), { recursive: true })
      fs.copyFileSync(from, to)
    }
  },
  realpathSync: Object.assign(file => {
    file = at(file)
    if (archive.has(file)) {
      if (!archive.kind(file)) throw failure('ENOENT', 'realpath', file)
      return file
    }
    return ask('realpath', file, () => sys.realpath(file))
  }, {}),
  readlinkSync(file) {
    file = at(file)
    if (archive.has(file)) throw failure('EINVAL', 'readlink', file)
    return ask('readlink', file, () => sys.readlink(file))
  },
  symlinkSync(target, file) {
    file = writable(at(file), 'symlink')
    ask('symlink', String(target), () => sys.symlink(String(target), file), file)
  },
  linkSync(from, to) { fs.copyFileSync(from, to) },
  chmodSync(file, mode) {
    file = writable(at(file), 'chmod')
    ask('chmod', file, () => sys.chmod(file, typeof mode === 'string' ? parseInt(mode, 8) : mode))
  },
  chownSync() {},
  lchownSync() {},
  utimesSync(file, atime, mtime) {
    file = writable(at(file), 'utime')
    const ms = t => (t instanceof Date ? t.getTime() : +t * 1000)
    ask('utime', file, () => sys.setTimes(file, ms(atime), ms(mtime)))
  },
  truncateSync(file, length = 0) { fs.writeFileSync(file, length ? fs.readFileSync(file).subarray(0, length) : '') },
  openSync(file, flags = 'r') {
    file = at(file)
    const { O_APPEND, O_TRUNC, O_CREAT, O_EXCL } = constants
    if (typeof flags === 'number') flags = flags & O_APPEND ? 'a' : flags & (O_TRUNC | O_CREAT) ? (flags & O_EXCL ? 'wx' : 'w') : flags & 3 ? 'r+' : 'r'
    if (flags.startsWith('w')) fs.writeFileSync(file, '', { flag: flags.includes('x') ? 'wx' : 'w' })
    else if (flags.startsWith('a')) fs.appendFileSync(file, '')
    else if (!raw(file, true)) throw failure('ENOENT', 'open', file)
    const fd = nextFd++
    files.set(fd, { path: file, flags, position: 0, data: null })
    return fd
  },
  closeSync(fd) {
    if (fd > 2) opened(fd, 'close')
    files.delete(fd)
  },
  writeSync(fd, data, offset, length, position) {
    if (typeof data !== 'string') data = data.subarray(typeof offset === 'number' ? offset : 0, typeof length === 'number' ? (offset || 0) + length : undefined)
    else position = offset
    const bytes = typeof data === 'string' ? Buffer.byteLength(data) : data.length
    if (fd === 1 || fd === 2) {
      sys.out(fd, data)
      return bytes
    }
    const f = opened(fd, 'write')
    f.data = null
    if (typeof position === 'number' && position < fs.statSync(f.path).size) {
      const all = Buffer.from(fs.readFileSync(f.path))
      const next = Buffer.alloc(Math.max(all.length, position + bytes))
      all.copy(next)
      Buffer.from(data).copy(next, position)
      fs.writeFileSync(f.path, next)
    } else ask('write', f.path, () => sys.write(f.path, data, true))
    return bytes
  },
  readSync(fd, buffer, offset, length, position) {
    if (offset !== null && typeof offset === 'object') ({ offset, length, position } = offset)
    offset = offset || 0
    if (length === undefined) length = buffer.length - offset
    const f = opened(fd, 'read')
    if (!f.data) f.data = fs.readFileSync(f.path)
    const from = typeof position === 'number' && position >= 0 ? position : f.position
    const part = f.data.subarray(from, from + length)
    buffer.set(part, offset)
    if (typeof position !== 'number' || position < 0) f.position += part.length
    return part.length
  },
  ftruncateSync(fd, length) { fs.truncateSync(opened(fd, 'ftruncate').path, length) },
  fsyncSync() {},
  fdatasyncSync() {},
  futimesSync(fd, atime, mtime) { fs.utimesSync(opened(fd, 'futime').path, atime, mtime) },
  fchmodSync(fd, mode) { fs.chmodSync(opened(fd, 'fchmod').path, mode) },
  opendirSync(dir) {
    const list = fs.readdirSync(dir, { withFileTypes: true })
    let i = 0
    return {
      path: dir, readSync: () => list[i++] || null, read: async () => list[i++] || null, closeSync() {}, async close() {},
      async *[Symbol.asyncIterator]() { yield* list },
    }
  },
  createWriteStream(file, options) {
    const { Writable } = require('stream')
    const o = typeof options === 'string' ? { encoding: options } : options || {}
    const fd = o.fd === undefined ? fs.openSync(file, o.flags || 'w') : o.fd
    const stream = new Writable({
      decodeStrings: false,
      write(chunk, encoding, done) {
        try {
          stream.bytesWritten += fs.writeSync(fd, typeof chunk === 'string' && !isText(encoding) ? Buffer.from(chunk, encoding) : chunk)
          done()
        } catch (err) {
          done(err)
        }
      },
      final(done) {
        if (o.autoClose !== false && fd > 2) fs.closeSync(fd)
        done()
      },
    })
    Object.assign(stream, { path: file, fd, bytesWritten: 0, close(done) { stream.end(done) } })
    process.nextTick(() => {
      stream.emit('open', fd)
      stream.emit('ready')
    })
    return stream
  },
  createReadStream(file, options) {
    const { Readable } = require('stream')
    const o = typeof options === 'string' ? { encoding: options } : options || {}
    let sent = false
    const stream = new Readable({
      highWaterMark: o.highWaterMark,
      read() {
        if (sent) return
        sent = true
        try {
          const all = fs.readFileSync(file)
          const part = all.subarray(o.start || 0, o.end === undefined ? undefined : o.end + 1)
          stream.bytesRead = part.length
          if (part.length) stream.push(part)
          stream.push(null)
        } catch (err) {
          stream.destroy(err)
        }
      },
    })
    if (o.encoding) stream.setEncoding(o.encoding)
    return Object.assign(stream, { path: file, bytesRead: 0, close(done) { stream.destroy(null, done) } })
  },
  watch() {
    const EventEmitter = require('events')
    return Object.assign(new EventEmitter(), { close() {}, ref() {}, unref() {} })
  },
  watchFile() {},
  unwatchFile() {},
}
fs.realpathSync.native = fs.realpathSync
fs.ReadStream = function ReadStream(file, options) { return fs.createReadStream(file, options) }
fs.WriteStream = function WriteStream(file, options) { return fs.createWriteStream(file, options) }

const promises = { constants: fs.constants }
for (const name of Object.keys(fs)) {
  if (!name.endsWith('Sync')) continue
  const sync = fs[name]
  const short = name.slice(0, -4)
  promises[short] = async (...args) => sync(...args)
  if (short === 'exists') {
    fs.exists = (file, done) => queueMicrotask(() => done(sync(file)))
    continue
  }
  fs[short] = (...args) => {
    const done = args.pop()
    if (typeof done !== 'function') throw Object.assign(new TypeError('The "cb" argument must be of type function. Received ' + typeof done), { code: 'ERR_INVALID_ARG_TYPE' })
    let value
    try {
      value = sync(...args)
    } catch (err) {
      internal.timerApi.setImmediate(done, err)
      return
    }
    if (short === 'read' || short === 'write') internal.timerApi.setImmediate(done, null, value, args[1])
    else internal.timerApi.setImmediate(done, null, value)
  }
}
fs.realpath.native = fs.realpath
promises.open = async (file, flags) => {
  const fd = fs.openSync(file, flags)
  const own = files.get(fd).path
  return {
    fd,
    readFile: async options => fs.readFileSync(own, options),
    writeFile: async (data, options) => fs.writeFileSync(own, data, options),
    appendFile: async (data, options) => fs.appendFileSync(own, data, options),
    write: async (...args) => ({ bytesWritten: fs.writeSync(fd, ...args), buffer: args[0] }),
    read: async (...args) => ({ bytesRead: fs.readSync(fd, ...args), buffer: args[0] }),
    stat: async () => fs.statSync(own),
    truncate: async length => fs.truncateSync(own, length),
    sync: async () => {},
    close: async () => fs.closeSync(fd),
  }
}
fs.promises = promises
module.exports = fs
