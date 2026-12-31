(() => {
  const blood = globalThis.__blood
  delete globalThis.__blood
  const info = JSON.parse(blood.info())
  const ROOT = '/bloodcept'

  const CALLS = {
    readText: 1, readBytes: 2, write: 3, stat: 4, list: 5, mkdir: 6, remove: 7, removeTree: 8, rename: 9, realpath: 10,
    readlink: 11, symlink: 12, copy: 13, chmod: 14, setTimes: 15, out: 16, exec: 17, random: 18, kill: 19, sleep: 20, typescript: 21,
    start: 22, look: 23, feed: 24, endFeed: 25,
  }
  const sys = {}
  for (const name in CALLS) sys[name] = (...args) => blood.sys(CALLS[name], ...args)
  sys.out = (fd, data) => blood.tell(CALLS.out, fd, data)

  const archive = {
    files: new Set(blood.archiveNames().split('\n')),
    dirs: new Map(),
    has: path => path.startsWith(ROOT + '/') || path === ROOT,
    kind(path) {
      if (archive.files.has(path)) return 1
      return archive.dirs.has(path) ? 2 : 0
    },
    text: path => blood.archiveText(path),
    bytes: path => blood.archiveBytes(path),
  }
  for (const file of archive.files) {
    let child = file
    let kind = 1
    for (;;) {
      const at = child.lastIndexOf('/')
      if (at <= 0) break
      const dir = child.slice(0, at)
      const known = archive.dirs.get(dir)
      if (known) {
        known.set(child.slice(at + 1), kind)
        break
      }
      archive.dirs.set(dir, new Map([[child.slice(at + 1), kind]]))
      child = dir
      kind = 2
    }
  }

  // ---------------------------------------------------------------- timers

  class Timeout {
    constructor(fn, args, ms, repeat) {
      this.fn = fn
      this.args = args
      this.ms = ms >= 1 && ms <= 2147483647 ? +ms : 1
      this.repeat = repeat
      this.live = false
      this.counted = true
    }
    ref() {
      if (!this.counted && this.live) timers.refs++
      this.counted = true
      return this
    }
    unref() {
      if (this.counted && this.live) timers.refs--
      this.counted = false
      return this
    }
    hasRef() { return this.counted }
    refresh() {
      timers.remove(this)
      timers.add(this)
      return this
    }
    close() {
      timers.remove(this)
      return this
    }
    [Symbol.toPrimitive]() { return this.id }
  }

  const timers = {
    list: [],
    immediates: [],
    byId: new Map(),
    refs: 0,
    serial: 0,
    add(t) {
      t.at = blood.now() + t.ms
      if (!t.id) t.id = ++timers.serial
      t.live = true
      if (t.counted) timers.refs++
      timers.byId.set(t.id, t)
      let lo = 0
      let hi = timers.list.length
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (timers.list[mid].at <= t.at) lo = mid + 1
        else hi = mid
      }
      timers.list.splice(lo, 0, t)
    },
    remove(t) {
      if (t !== null && typeof t !== 'object') t = timers.byId.get(+t)
      if (!t) return
      if (t.immediate) {
        t.immediate = null
        return
      }
      if (!t.live) return
      t.live = false
      if (t.counted) timers.refs--
      timers.byId.delete(t.id)
      timers.list.splice(timers.list.indexOf(t), 1)
    },
    tick() {
      while (timers.immediates.length) {
        const next = timers.immediates.shift()
        if (!next.immediate) continue
        next.immediate(...next.args)
        return 0
      }
      const t = timers.list[0]
      if (!t) return -1
      const left = t.at - blood.now()
      if (left <= 0) {
        timers.remove(t)
        if (t.repeat) timers.add(t)
        t.fn(...t.args)
        return 0
      }
      return timers.refs ? Math.max(left, 0.05) : -1
    },
  }
  const checkFn = fn => {
    if (typeof fn !== 'function') throw Object.assign(new TypeError('The "callback" argument must be of type function.'), { code: 'ERR_INVALID_ARG_TYPE' })
  }
  const start = repeat => (fn, ms, ...args) => {
    checkFn(fn)
    const t = new Timeout(fn, args, ms, repeat)
    timers.add(t)
    return t
  }
  const settled = Promise.resolve()
  const timerApi = {
    setTimeout: start(false),
    setInterval: start(true),
    clearTimeout: timers.remove,
    clearInterval: timers.remove,
    clearImmediate: timers.remove,
    setImmediate(fn, ...args) {
      checkFn(fn)
      const t = { immediate: fn, args, ref() { return t }, unref() { return t }, hasRef: () => true }
      timers.immediates.push(t)
      return t
    },
    queueMicrotask(fn) {
      checkFn(fn)
      settled.then(() => {
        try {
          fn()
        } catch (err) {
          uncaught(err)
        }
      })
    },
  }

  // ---------------------------------------------------------------- modules

  const NAMES = JSON.parse(blood.archiveText(ROOT + '/node/names.json'))
  const BUILTINS = Object.keys(NAMES)
  const builtinSet = new Set(BUILTINS)
  const builtinName = spec => {
    if (spec.startsWith('node:')) return spec.slice(5)
    if (spec.startsWith('bloodcept:')) return spec
    return builtinSet.has(spec) ? spec : ''
  }

  const dirname = path => {
    const at = path.lastIndexOf('/')
    return at > 0 ? path.slice(0, at) : '/'
  }
  const normalize = path => {
    if (!path.includes('/.') && !path.includes('//')) return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
    const out = []
    for (const part of path.split('/')) {
      if (part === '' || part === '.') continue
      if (part === '..') out.pop()
      else out.push(part)
    }
    return '/' + out.join('/')
  }
  const toUrl = path => 'file://' + encodeURI(path).replace(/[?#]/g, encodeURIComponent)
  const toPath = url => decodeURIComponent(url.slice(7).replace(/[?#].*$/s, ''))
  const withoutMark = text => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)

  const kinds = new Map()
  const kindOf = path => {
    if (archive.has(path)) return archive.kind(path)
    const known = kinds.get(path)
    if (known) return known
    const s = sys.stat(path, true)
    const kind = s ? s[0] : 0
    if (kind) kinds.set(path, kind)
    return kind
  }
  const links = new Map()
  const realpath = path => {
    if (archive.has(path)) return path
    let real = links.get(path)
    if (!real) links.set(path, (real = sys.realpath(path)))
    return real
  }
  const readText = path => withoutMark(archive.has(path) ? archive.text(path) : sys.readText(path))

  const packages = new Map()
  const packageAt = dir => {
    let pkg = packages.get(dir)
    if (pkg === undefined) {
      const file = dir === '/' ? '/package.json' : dir + '/package.json'
      pkg = kindOf(file) === 1 ? JSON.parse(readText(file)) : null
      if (pkg) pkg = { dir, json: pkg }
      packages.set(dir, pkg)
    }
    return pkg
  }
  const packageOf = path => {
    for (let dir = dirname(path); ; dir = dirname(dir)) {
      if (dir.endsWith('/node_modules')) return null
      const pkg = packageAt(dir)
      if (pkg) return pkg
      if (dir === '/') return null
    }
  }

  const moduleError = (spec, from, relative, esm) => {
    const what = esm
      ? 'Cannot find ' + (relative ? "module '" : "package '") + spec + "' imported from " + from
      : "Cannot find module '" + spec + "'\nRequire stack:\n- " + from
    return Object.assign(new Error(what), { code: esm ? 'ERR_MODULE_NOT_FOUND' : 'MODULE_NOT_FOUND' })
  }

  const EXTENSIONS = ['.js', '.json', '.mjs', '.cjs', '.ts', '.mts', '.cts']
  const TS_FOR = { '.js': ['.ts', '.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] }
  const asFile = path => {
    if (kindOf(path) === 1) return path
    for (const ext of EXTENSIONS) if (kindOf(path + ext) === 1) return path + ext
    const at = path.lastIndexOf('.')
    for (const ext of TS_FOR[path.slice(at)] || []) if (kindOf(path.slice(0, at) + ext) === 1) return path.slice(0, at) + ext
    return ''
  }
  const asIndex = path => {
    for (const ext of EXTENSIONS) if (kindOf(path + '/index' + ext) === 1) return path + '/index' + ext
    return ''
  }
  const asPath = path => {
    const file = path.endsWith('/') ? '' : asFile(normalize(path))
    if (file) return file
    path = normalize(path)
    if (kindOf(path) !== 2) return ''
    const pkg = packageAt(path)
    if (pkg && typeof pkg.json.main === 'string') {
      const main = normalize(path + '/' + pkg.json.main)
      const found = asFile(main) || asIndex(main)
      if (found) return found
    }
    return asIndex(path)
  }

  // Libraries that have to be taken in their browser form: their Node form works on sockets.
  const BROWSER_FORM = new Set(['axios'])
  const mapped = (pkg, file) => {
    if (!BROWSER_FORM.has(pkg.json.name) || typeof pkg.json.browser !== 'object') return file
    const to = pkg.json.browser['.' + file.slice(pkg.dir.length)]
    return to ? normalize(pkg.dir + '/' + to) : file
  }

  const fromExports = (pkg, entry, esm) => {
    const browser = BROWSER_FORM.has(pkg.json.name)
    const found = builtin('bloodcept:exports')[entry.startsWith('#') ? 'imports' : 'exports'](pkg.json, entry, {
      unsafe: true,
      conditions: [browser ? 'browser' : 'node', esm || browser ? 'import' : 'require', 'module-sync', 'default'],
    })
    if (!found) return ''
    const list = Array.isArray(found) ? found : [found]
    if (entry.startsWith('#') && !list[0].startsWith('.')) return resolve(list[0], pkg.dir + '/package.json', esm)
    for (const file of list) {
      const path = normalize(pkg.dir + '/' + file)
      if (kindOf(path) === 1) return path
    }
    return ''
  }

  const inPackage = (dir, rest, esm) => {
    const pkg = packageAt(dir)
    if (pkg && pkg.json.exports !== undefined && pkg.json.exports !== null) {
      const file = fromExports(pkg, rest ? './' + rest : '.', esm)
      if (!file) {
        throw Object.assign(new Error("Package subpath './" + rest + "' is not defined by \"exports\" in " + dir + '/package.json'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' })
      }
      return mapped(pkg, file)
    }
    const file = asPath(rest ? dir + '/' + rest : dir)
    return pkg && file ? mapped(pkg, file) : file
  }

  // The tests must get the CodeceptJS that runs them, whatever version is installed next to them.
  const OURS = new Set(['codeceptjs', '@codeceptjs/helper', 'tsx', 'ts-node'])

  const upwards = (from, id, rest, esm) => {
    for (let at = from; ; at = dirname(at)) {
      if (!at.endsWith('/node_modules')) {
        const place = (at === '/' ? '' : at) + '/node_modules/' + id
        if (kindOf(place) === 2) {
          const found = inPackage(place, rest, esm)
          if (found) return found
        }
      }
      if (at === '/') return ''
    }
  }
  // Where the tests are: the current directory and that of the config, the first file loaded from the disk.
  const projects = [info.cwd]

  // CodeceptJS taken by its path is the one inside as well: two of them would not see each other's steps.
  const inside = path => {
    const pkg = packageOf(path)
    if (!pkg || pkg.json.name !== 'codeceptjs') return path
    const own = ROOT + '/node_modules/codeceptjs' + path.slice(pkg.dir.length)
    return archive.kind(own) === 1 ? own : path
  }

  // The aliases in `paths` of the nearest tsconfig.json.
  const aliases = new Map()
  const aliased = (spec, dir) => {
    let find = aliases.get(dir)
    if (find === undefined) {
      let at = dir
      while (at !== '/' && kindOf(at + '/tsconfig.json') !== 1) at = dirname(at)
      find = null
      if (at !== '/') {
        const { parseTsconfig, createPathsMatcher } = builtin('bloodcept:tsconfig')
        const path = at + '/tsconfig.json'
        try { find = createPathsMatcher({ path, config: parseTsconfig(path) }) } catch {}
      }
      aliases.set(dir, find)
    }
    for (const path of (find && find(spec)) || []) {
      const found = asPath(path)
      if (found) return found
    }
    return ''
  }

  const resolved = new Map()
  function resolve(spec, from, esm) {
    const name = builtinName(spec)
    if (name) return 'node:' + name
    if (spec.startsWith('file:')) return resolve(toPath(spec), from, esm)
    const dir = dirname(from)
    const key = (esm ? 'i' : 'r') + dir + '\n' + spec
    let found = resolved.get(key)
    if (found) return found
    const relative = spec === '.' || spec === '..' || spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/')
    if (!relative && !archive.has(from) && !from.includes('/node_modules/')) found = aliased(spec, dir)
    if (found) {
      // An alias.
    } else if (relative) {
      found = asPath(spec.startsWith('/') ? spec : dir + '/' + spec)
      if (found.includes('/node_modules/')) {
        const pkg = packageOf(found)
        if (pkg) found = mapped(pkg, found)
      }
    } else if (spec.startsWith('#')) {
      const pkg = packageOf(from)
      found = pkg ? fromExports(pkg, spec, esm) : ''
      if (found.startsWith('node:')) return found
    } else {
      const parts = spec.split('/')
      const id = spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
      const rest = spec.slice(id.length + 1)
      if (OURS.has(id)) found = inPackage(ROOT + '/node_modules/' + id, rest, esm)
      else {
        const own = packageOf(from)
        if (own && own.json.name === id && own.json.exports) found = inPackage(own.dir, rest, esm)
        if (!found) found = upwards(dir, id, rest, esm)
        // An installed CodeceptJS sees the packages next to it, and they see the ones it came with.
        if (!found && archive.has(dir)) for (const start of projects) if (!found) found = upwards(start, id, rest, esm)
        if (!found && !archive.has(dir)) found = upwards(ROOT, id, rest, esm)
      }
    }
    if (found && !archive.has(found)) found = inside(found)
    if (!found) throw moduleError(relative ? normalize(spec.startsWith('/') ? spec : dir + '/' + spec) : spec, from, relative, esm)
    found = realpath(found)
    resolved.set(key, found)
    return found
  }

  const extension = path => {
    const at = path.lastIndexOf('.')
    return at > path.lastIndexOf('/') ? path.slice(at) : ''
  }
  const ESM_SYNTAX = /^\s*(?:import\s*["'{*\w$]|export\s+(?:default|const|let|var|class|function|async)\b|export\s*[{*])/m
  const isEsm = (path, ext, source) => {
    if (ext === '.mjs' || ext === '.mts') return true
    if (ext === '.cjs' || ext === '.cts' || ext === '.json') return false
    const pkg = packageOf(path)
    const type = pkg && pkg.json.type
    if (type === 'module') return true
    if (type === 'commonjs') return false
    if (!ESM_SYNTAX.test(source)) return false
    try {
      blood.compile(wrap(source), path)
      return false
    } catch {
      return true
    }
  }
  const wrap = source => '(function (exports, require, module, __filename, __dirname) {' + (source.startsWith('#!') ? '//' : '') + source + '\n})'
  const isTs = ext => ext === '.ts' || ext === '.mts' || ext === '.cts' || ext === '.tsx'
  const NAMESPACE = /^\s*(?:export\s+)?(?:namespace|module)\s+[\w$.]+\s*\{/m
  const stripTypes = (source, path, esm) => {
    // The engine takes types out in no time, with every line and column in its place. What has to be rewritten is left to
    // sucrase, which keeps the lines: enums, properties made by a constructor, JSX, import in a CommonJS module.
    if (!path.endsWith('.tsx') && (esm || !ESM_SYNTAX.test(source))) {
      const code = sys.typescript(source, esm, false) ?? (NAMESPACE.test(source) ? sys.typescript(source, esm, true) : null)
      if (code !== null) return code
    }
    const { transform } = builtin('bloodcept:sucrase')
    return transform(source, { transforms: esm ? ['typescript'] : ['typescript', 'imports'], disableESTransforms: true, filePath: path }).code
  }

  class Module {
    constructor(id, parent) {
      this.id = id
      this.path = dirname(id)
      this.exports = {}
      this.filename = id
      this.loaded = false
      this.children = []
      this.paths = Module._nodeModulePaths(this.path)
      Object.defineProperty(this, 'parent', { value: parent, writable: true, configurable: true })
    }
    require(spec) {
      return requireFrom(this, spec)
    }
    _compile(source, filename) {
      const run = blood.compile(wrap(source), filename)
      return run.call(this.exports, this.exports, makeRequire(this), this, filename, dirname(filename))
    }
    static _nodeModulePaths(from) {
      const out = []
      for (let dir = from; ; dir = dirname(dir)) {
        if (!dir.endsWith('/node_modules')) out.push((dir === '/' ? '' : dir) + '/node_modules')
        if (dir === '/') return out
      }
    }
    static _resolveFilename(spec, parent) {
      return bare(resolve(spec, (parent && parent.filename) || info.cwd + '/x', false))
    }
    static _load(spec, parent) {
      return requireFrom(parent || new Module(info.cwd + '/x'), spec)
    }
    static createRequire(from) {
      from = String(from)
      return makeRequire(new Module(from.startsWith('file:') ? toPath(from) : from))
    }
    static isBuiltin(name) {
      return builtinSet.has(String(name).replace(/^node:/, ''))
    }
    static register() {}
    static syncBuiltinESMExports() {}
    static findSourceMap() {}
    static enableCompileCache() { return {} }
    static wrap(source) { return '(function (exports, require, module, __filename, __dirname) { ' + source + '\n});' }
  }
  Module.Module = Module
  Module._cache = Object.create(null)
  Module._extensions = Object.create(null)
  Module._pathCache = Object.create(null)
  Module.builtinModules = BUILTINS
  Module.globalPaths = []
  const bare = found => (found.startsWith('node:') ? found.slice(5) : found)

  Module._extensions['.json'] = (module, path) => {
    try {
      module.exports = JSON.parse(readText(path))
    } catch (err) {
      err.message = path + ': ' + err.message
      throw err
    }
  }
  Module._extensions['.node'] = (module, path) => {
    throw Object.assign(new Error('Native addons are not supported by bloodcept: ' + path), { code: 'ERR_DLOPEN_FAILED' })
  }
  Module._extensions['.js'] = (module, path) => {
    const ext = extension(path)
    let source = readText(path)
    if (isEsm(path, ext, source)) {
      const ns = blood.importNow(toUrl(path))
      module.exports = 'module.exports' in ns ? ns['module.exports'] : ns
      return
    }
    if (isTs(ext)) source = stripTypes(source, path, false)
    module._compile(source, path)
  }

  function loadFile(path, parent) {
    const known = Module._cache[path]
    if (known) return known
    const module = new Module(path, parent)
    Module._cache[path] = module
    if (parent) parent.children.push(module)
    const load = Module._extensions[extension(path)] || Module._extensions['.js']
    try {
      load(module, path)
      module.loaded = true
    } catch (err) {
      delete Module._cache[path]
      throw err
    }
    return module
  }

  function requireFrom(parent, spec) {
    if (typeof spec !== 'string') throw Object.assign(new TypeError('The "id" argument must be of type string. Received ' + typeof spec), { code: 'ERR_INVALID_ARG_TYPE' })
    const found = resolve(spec, parent.filename, false)
    if (found.startsWith('node:')) return builtin(found.slice(5))
    return loadFile(found, parent).exports
  }

  function makeRequire(module) {
    const require = spec => requireFrom(module, spec)
    require.resolve = (spec, options) => {
      const from = options && options.paths && options.paths.length ? options.paths[0] + '/x' : module.filename
      return bare(resolve(spec, from, false))
    }
    require.resolve.paths = () => module.paths
    require.cache = Module._cache
    require.extensions = Module._extensions
    require.main = mainModule
    return require
  }
  const mainModule = new Module(ROOT + '/node_modules/codeceptjs/bin/codecept.js')

  // ---------------------------------------------------------------- built-in modules

  const builtins = new Map()
  const internal = { blood, sys, info, archive, timers, timerApi, toUrl, toPath, normalize, dirname, ROOT, Module, resolve, kinds, builtin, readText, extension, isEsm }
  function builtin(name) {
    if (builtins.has(name)) return builtins.get(name).exports
    const file = ROOT + '/node/' + name.replace('bloodcept:', '_').replace('/', '_') + '.js'
    const source = blood.archiveText(file)
    if (source === null) throw Object.assign(new Error('No such built-in module: node:' + name), { code: 'ERR_UNKNOWN_BUILTIN_MODULE' })
    const module = { exports: {}, id: name, filename: file }
    builtins.set(name, module)
    const run = blood.compile('(function (exports, require, module, __filename, __dirname, internal) {' + source + '\n})', 'node:' + name)
    run.call(module.exports, module.exports, spec => builtin(builtinName(spec) || spec), module, file, ROOT + '/node', internal)
    return module.exports
  }
  builtins.set('timers', { exports: { ...timerApi, get promises() { return builtin('timers/promises') } } })
  builtins.set('module', { exports: Module })

  // ---------------------------------------------------------------- ES modules

  const NAME = /^[A-Za-z_$][\w$]*$/
  const wrapped = new Map()
  Object.defineProperty(globalThis, Symbol.for('bloodcept.wrapped'), { value: key => wrapped.get(key) })
  // Statically named exports for what is only an object: each of its properties at this moment.
  const wrapperOf = (key, exports) => {
    wrapped.set(key, exports)
    const lines = ['const m = globalThis[Symbol.for("bloodcept.wrapped")](' + JSON.stringify(key) + ');export default m;']
    if (exports !== null && (typeof exports === 'object' || typeof exports === 'function')) {
      const names = new Set(Object.keys(exports))
      let i = 0
      if (builtinSet.has(key)) {
        for (const name of Object.getOwnPropertyNames(exports)) names.add(name)
        // What we don't have still links: a package that imports it may never call it.
        for (const name in NAMES[key]) {
          if (names.has(name) || !NAME.test(name)) continue
          lines.push(NAMES[key][name] ? 'function _' + i + '(){throw new Error("' + key + '.' + name + ' is not supported by bloodcept")};' : 'let _' + i + ';', 'export{_' + i + ' as ' + name + '};')
          i++
        }
      }
      for (const name of names) {
        if (name === 'default' || !NAME.test(name)) continue
        lines.push('let _' + i + ';try{_' + i + '=m[' + JSON.stringify(name) + ']}catch{};export{_' + i + ' as ' + name + '};')
        i++
      }
    }
    return lines.join('')
  }

  const hook = (kind, a, b) => {
    if (kind === 0) {
      if (b.startsWith('data:')) return b
      const query = /^(?:[./]|file:)/.test(b) ? b.match(/\?.*$/s) : null
      const spec = query ? b.slice(0, query.index) : b
      const from = a.startsWith('file:') ? toPath(a) : a.startsWith('/') ? a : info.cwd + '/x'
      const found = resolve(spec, from, true)
      return found.startsWith('node:') ? found : toUrl(found) + (query ? query[0] : '')
    }
    if (a.startsWith('node:')) {
      const name = a.slice(5)
      return wrapperOf(name, builtin(name))
    }
    if (a.startsWith('data:')) {
      const [, base64, body] = a.match(/^data:[^,]*?(;base64)?,(.*)$/s)
      return base64 ? blood.utf8(blood.unbase64(body)) : decodeURIComponent(body)
    }
    const path = toPath(a)
    const ext = extension(path)
    if (projects.length === 1 && !archive.has(path)) projects.push(dirname(path))
    if (b) return readText(path)
    if (ext === '.json') return 'export default ' + readText(path)
    let source = readText(path)
    if (ext === '.node' || !isEsm(path, ext, source)) return wrapperOf(path, loadFile(path, null).exports)
    if (isTs(ext)) source = stripTypes(source, path, true)
    if (source.startsWith('#!')) source = '//' + source
    if (/import\.meta\.(?:dirname|filename)/.test(source)) {
      source = 'import.meta.filename=' + JSON.stringify(path) + ';import.meta.dirname=' + JSON.stringify(dirname(path)) + ';' + source
    }
    return source
  }
  blood.setModuleHook(hook)

  // ---------------------------------------------------------------- messages

  const cdp = {
    onmessage: null,
    send(text) { blood.send(1, 0, text) },
  }
  internal.cdp = cdp

  const http = {
    calls: new Map(),
    serial: 0,
    start(request, body, done) {
      const id = ++http.serial
      http.calls.set(id, { done, head: null })
      blood.send(2, id, JSON.stringify(request), body)
      return id
    },
    abort(id) {
      if (http.calls.delete(id)) blood.send(3, id, '')
    },
    receive(id, head, body, error) {
      const call = http.calls.get(id)
      if (!call) return
      if (head) {
        call.head = JSON.parse(head)
        return
      }
      http.calls.delete(id)
      call.done(error, call.head, body)
    },
  }
  internal.http = http

  // ---------------------------------------------------------------- globals

  const define = (name, value) => Object.defineProperty(globalThis, name, { value, writable: true, configurable: true, enumerable: false })
  const lazy = (name, get) =>
    Object.defineProperty(globalThis, name, {
      configurable: true,
      enumerable: false,
      get() {
        const value = get()
        define(name, value)
        return value
      },
      set(value) { define(name, value) },
    })
  define('global', globalThis)
  for (const name of ['XMLHttpRequest', 'WebSocket', 'EventSource', 'self', 'WorkerGlobalScope', 'DedicatedWorkerGlobalScope', 'importScripts', 'WorkerNavigator', 'WorkerLocation', 'FileReaderSync']) delete globalThis[name]
  for (const name in timerApi) define(name, timerApi[name])
  AbortSignal.timeout = ms => {
    const controller = new AbortController()
    timerApi.setTimeout(() => controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), ms).unref()
    return controller.signal
  }
  for (const name of ['fetch', 'crypto', 'performance', 'atob', 'btoa', 'navigator']) lazy(name, () => builtin('bloodcept:web')[name])
  lazy('Buffer', () => builtin('buffer').Buffer)

  const process = builtin('process')
  define('process', process)
  define('console', builtin('console'))

  let leaving = false
  const leave = code => {
    if (code !== undefined) process.exitCode = code
    if (!leaving) {
      leaving = true
      process._exiting = true
      process.emit('exit', process.exitCode || 0)
    }
    blood.exit(process.exitCode || 0)
  }
  internal.leave = leave
  const fatal = err => {
    const { inspect } = builtin('util')
    const text = err instanceof Error ? inspect(err) : 'Uncaught:\n' + inspect(err)
    sys.out(2, text + '\n')
    leave(1)
  }
  function uncaught(err) {
    if (process.listenerCount('uncaughtException')) process.emit('uncaughtException', err, 'uncaughtException')
    else fatal(err)
  }

  let idle = false
  timerApi.setImmediate(() => {
    import(toUrl(ROOT + '/node_modules/codeceptjs/bin/codecept.js')).catch(uncaught)
  })

  return (kind, a, b, c, d) => {
    if (kind !== 0 && kind !== 4) idle = false
    switch (kind) {
      case 0: {
        const next = timers.tick()
        if (next === 0) idle = false
        return next
      }
      case 1:
        if (cdp.onmessage) cdp.onmessage(a)
        return -1
      case 2:
        http.receive(a, b, c, d)
        return -1
      case 3:
        if (process.listenerCount(a)) process.emit(a, a)
        else leave(a === 'SIGINT' ? 130 : 143)
        return -1
      case 4:
        if (timers.immediates.length || timers.refs || http.calls.size) return -1
        if (!idle) {
          idle = true
          process.emit('beforeExit', process.exitCode || 0)
          return -1
        }
        leave()
        return -1
      case 5:
        if (process.listenerCount('unhandledRejection')) process.emit('unhandledRejection', a, undefined)
        else uncaught(a)
        return -1
      case 6:
        uncaught(a)
        return -1
    }
  }
})()
