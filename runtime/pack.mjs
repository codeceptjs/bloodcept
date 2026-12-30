// Puts CodeceptJS, what it needs and the Node modules it is written against at the end of the engine's binary.
//   node pack.mjs [--codeceptjs DIR] [--browser DIR] [--core FILE] [--out FILE] [--archive FILE] [--notices FILE] [--version VERSION]
// Pack on the system the binary is for: the constants of its Node modules are those of the Node that runs this.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { builtinModules, createRequire, isBuiltin } from 'node:module'
import { parseArgs } from 'node:util'
import { build } from 'esbuild'

const here = import.meta.dirname
const { values: options } = parseArgs({
  options: {
    codeceptjs: { type: 'string', default: path.join(here, '../out/CodeceptJS') },
    browser: { type: 'string', default: path.join(here, '../out/blood-browser') },
    core: { type: 'string', default: path.join(here, '../out/bloodcept-release') },
    out: { type: 'string', default: path.join(here, '../out/bloodcept') },
    archive: { type: 'string', default: path.join(here, '../out/bloodcept.pack') },
    notices: { type: 'string', default: path.join(here, '../out/NOTICES.txt') },
    version: { type: 'string', default: '0.0.0-dev' },
  },
})
const codecept = fs.realpathSync(options.codeceptjs)
const require = createRequire(import.meta.url)
const ROOT = '/bloodcept'
const files = new Map()
const add = (to, content) => files.set(ROOT + '/' + to, Buffer.from(content))
const walk = dir => fs.readdirSync(dir, { withFileTypes: true, recursive: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name))

// Node's modules: ours as they are, the libraries behind them bundled. unenv has the modules we have nothing for and pieces for some that we do.
add('boot.js', fs.readFileSync(path.join(here, 'boot.js')))
for (const file of walk(path.join(here, 'node'))) add('node/' + path.basename(file), fs.readFileSync(file))
process.noDeprecation = true
add('node/_machine.js', 'module.exports=' + JSON.stringify({ version: options.version, arch: process.arch, os: os.constants, fs: fs.constants, zlib: zlib.constants, constants: require('constants') }))
const used = new Set()
const packageOf = file => file.match(/^.*\/node_modules\/(?:@[^/]+\/)?[^/]+/)[0]
const libraries = {
  _assert: 'assert/build/assert.js', _buffer: 'buffer/index.js', _events: 'events/events.js', _inspect: 'node-inspect-extracted/dist/inspect.js', _minimatch: 'minimatch/dist/commonjs/index.js',
  _path: 'path-browserify/index.js', _punycode: 'punycode/punycode.js', _querystring: 'querystring/index.js', _stream: 'readable-stream/lib/stream.js', _exports: 'resolve.exports/dist/index.js',
  _string_decoder: 'string_decoder/lib/string_decoder.js', _sucrase: 'sucrase/dist/index.js', _url: 'url/url.js', _parseargs: '@pkgjs/parseargs/index.js',
  _tsconfig: 'get-tsconfig/dist/index.mjs',
}
for (const name of ['cluster', 'domain', 'http2', 'inspector', 'inspector/promises', 'repl', 'trace_events', 'wasi']) libraries[name.replace('/', '_')] = 'unenv/dist/runtime/node/' + name + '.mjs'
for (const name of ['dgram', 'dns', 'dns/promises', 'perf_hooks', 'tls', 'v8']) libraries['_unenv_' + name.replace('/', '_')] = 'unenv/dist/runtime/node/' + name + '.mjs'
await Promise.all(Object.entries(libraries).map(async ([name, entry]) => {
  const result = await build({
    entryPoints: [path.join(here, 'node_modules', entry)], bundle: true, write: false, metafile: true, format: 'cjs', platform: 'node', target: 'es2022', minify: true, keepNames: true, legalComments: 'none', logLevel: 'error',
    footer: entry.startsWith('unenv/') ? { js: 'module.exports=module.exports.default||module.exports' } : {},
    plugins: [{ name: 'process', setup(b) { b.onResolve({ filter: /^process\/$/ }, () => ({ path: 'process', external: true })) } }],
  })
  for (const input of Object.keys(result.metafile.inputs)) if (input.includes('node_modules/')) used.add(packageOf(path.resolve(input)))
  add('node/' + name + '.js', result.outputFiles[0].text.replaceAll('[unenv] ', '').replaceAll(' is not implemented yet!', ' is not supported by bloodcept'))
}))
// Everything Node's modules export, 1 for a function: a package may import by name what we don't have.
const exported = name => Object.fromEntries(Object.keys(require(name)).map(key => [key, typeof require(name)[key] === 'function' ? 1 : 0]))
const provided = name => name === 'timers' || name === 'module' || files.has(ROOT + '/node/' + name.replace('/', '_') + '.js')
add('node/names.json', JSON.stringify(Object.fromEntries(builtinModules.filter(provided).map(name => [name, exported(name)]))))

// CodeceptJS and every file it can load.
const overrides = path.join(here, 'overrides')
const replaced = new Set(walk(path.join(overrides, 'codeceptjs')).map(f => path.relative(path.join(overrides, 'codeceptjs'), f)))
// What asks questions, sets up a project or serves an agent needs a terminal and Node; workers need threads.
const absent = {
  commands: ['init', 'init:agent', 'skills', 'migrate', 'shell', 'gherkin:init', 'generate:test', 'generate:pageobject', 'generate:object', 'generate:helper', 'generate:heal', 'generate:properties', 'generate:prompt', 'run-workers', 'run-multiple'],
  files: /^(bin\/(?!codecept\.js)|lib\/command\/(init|initAgent|skills|configMigrate|interactive|generate|query|gherkin\/init|run-workers|run-multiple)\.js$)/,
}
const own = ['bin', 'lib', 'translations'].flatMap(dir => walk(path.join(codecept, dir))).map(f => path.relative(codecept, f)).filter(f => !absent.files.test(f))
const instead = fs.readdirSync(path.join(overrides, 'modules')).map(name => name.replace('.js', ''))
const heavy = new Set([...instead, 'playwright', 'playwright-core', 'puppeteer', 'puppeteer-core', 'webdriver', 'webdriverio', 'appium', 'testcafe', 'ws', '@wdio/utils', 'esbuild', 'tsx', 'ts-node', 'electron'])
// `require` made by createRequire is not followed by the trace, so what it names is given to it.
const wanted = new Set(Object.keys(JSON.parse(fs.readFileSync(path.join(codecept, 'package.json'))).dependencies))
const lazy = new Set(own.filter(f => f.endsWith('.js')).flatMap(f => [...fs.readFileSync(path.join(codecept, f), 'utf8').matchAll(/\brequire\(['"]([^'"]+)['"]\)/g)].map(m => m[1])).filter(name => wanted.has(name) && !heavy.has(name)))
const traced = await build({
  stdin: { contents: [...lazy].map(name => 'import ' + JSON.stringify(name)).join('\n'), resolveDir: codecept, sourcefile: 'lazy.js' },
  entryPoints: own.filter(f => f.endsWith('.js') && !replaced.has(f) && !f.startsWith('lib/template')).map(f => path.join(codecept, f)).concat(walk(path.join(overrides, 'codeceptjs'))),
  bundle: true, write: false, metafile: true, format: 'esm', platform: 'node', outdir: '/tmp/none', conditions: [], mainFields: ['main'], logLevel: 'silent', allowOverwrite: true,
  loader: { '.node': 'empty' },
  plugins: [{
    name: 'trace',
    setup(b) {
      b.onResolve({ filter: /.*/ }, async args => {
        if (args.pluginData === 'again' || args.kind === 'entry-point') return
        const name = args.path.startsWith('@') ? args.path.split('/').slice(0, 2).join('/') : args.path.split('/')[0]
        if (isBuiltin(args.path) || args.path.startsWith('bloodcept:') || heavy.has(name)) return { external: true }
        const resolveDir = args.resolveDir.startsWith(overrides) ? path.join(codecept, 'lib') : args.resolveDir
        const found = await b.resolve(args.path, { kind: args.kind, resolveDir, importer: args.importer, pluginData: 'again' })
        return found.errors.length ? { external: true } : found
      })
    },
  }],
}).catch(err => { throw new Error(err.errors.slice(0, 20).map(e => e.text + ' ' + (e.location ? e.location.file + ':' + e.location.line : '')).join('\n')) })

const libs = path.join(codecept, 'node_modules')
const at = file => path.relative(libs, file)
const manifests = file => {
  for (let dir = path.dirname(file); dir.length > libs.length; dir = path.dirname(dir)) {
    const json = path.join(dir, 'package.json')
    if (path.basename(dir) !== 'node_modules' && fs.existsSync(json) && !files.has(ROOT + '/node_modules/' + at(json))) add('node_modules/' + at(json), fs.readFileSync(json))
  }
}
const includeFile = file => {
  add('node_modules/' + at(file), fs.readFileSync(file))
  manifests(file)
  used.add(packageOf(file))
}
for (const input of Object.keys(traced.metafile.inputs)) {
  const file = path.resolve(input)
  if (file.startsWith(libs + '/')) includeFile(file)
}
// Taken in its browser form, which the trace does not follow.
for (const part of ['index.js', 'lib', 'dist/browser']) {
  const place = path.join(libs, 'axios', part)
  for (const file of fs.statSync(place).isDirectory() ? walk(place) : [place]) if (!/\.map$|\.min\./.test(file)) includeFile(file)
}
for (const file of own) add('node_modules/codeceptjs/' + file, fs.readFileSync(path.join(codecept, file)))
add('node_modules/codeceptjs/package.json', fs.readFileSync(path.join(codecept, 'package.json')))
// A browser of any name is the one inside: elements are asked the DevTools way, and there is no server to find.
const patch = (file, from, to) => {
  const name = ROOT + '/node_modules/codeceptjs/' + file
  const text = files.get(name).toString()
  if (!text.includes(from)) throw new Error(file + ' has changed: it no longer has ' + from)
  files.set(name, Buffer.from(text.replace(from, () => to)))
}
patch('bin/codecept.js', "program.on('command:*', cmd => {\n", `const absent = program.commands.filter(command => ${JSON.stringify(absent.commands)}.includes(command.name()))
program.name('bloodcept').commands = program.commands.filter(command => !absent.includes(command))
program.on('command:*', cmd => {
  const known = absent.find(command => [command.name(), ...command.aliases()].includes(cmd[0]))
  if (known) {
    error('bloodcept only runs tests and has no "' + cmd[0] + '". With Node: npx codeceptjs ' + cmd[0])
    process.exitCode = 1
    return
  }
`)
patch('bin/codecept.js', "if (process.argv.length <= 2) {\n  program.outputHelp()\n", "if (process.argv.length <= 2) {\n  program.outputHelp()\n  process.exit()\n")
patch('lib/element/WebElement.js', 'let ctor = helper.constructor', "if (helper._evaluateOnElement) return 'playwright'\n    let ctor = helper.constructor")
patch('lib/helper/CDPBrowser.js', 'let endpoint = this.options.endpoint', "return 'bloodcept:'\n    let endpoint = this.options.endpoint")
patch('lib/helper/CDPBrowser.js', "await this.cdp.send('Target.createTarget', { url: 'about:blank' })", 'await this._newTarget()')
patch('lib/helper/clientscripts/cdpBrowserClient.js', 'const out = []\n      const res', "const out = []\n      if (root) value = value.replace(/^(\\(*)\\/\\//, '$1.//')\n      const res")
patch('lib/helper/clientscripts/cdpBrowserClient.js', 'element: els => els[0],', 'element: els => els[0],\n    elements: els => els,')
// Until CodeceptJS has it: a plugin that fails when a test starts must not stop the recorder, or the run never ends.
const starting = "runHelpersHook('_test', test)\n    recorder."
if (files.get(ROOT + '/node_modules/codeceptjs/lib/listener/helpers.js').includes(starting + 'catch(')) patch('lib/listener/helpers.js', starting + 'catch(', starting + 'catchWithoutStop(')
// Like Bun, the engine reads TypeScript itself.
const transpile = 'export async function transpileTypeScript(mainFilePath, typescript) {'
patch('lib/utils/typescript.js', transpile, "import { loadable } from 'bloodcept:typed'\n" + transpile + `
  mainFilePath = path.resolve(mainFilePath)
  if (loadable(mainFilePath)) return { tempFile: pathToFileURL(mainFilePath).href, allTempFiles: [], fileMapping: new Map() }`)
for (const [name, content] of files) if (name.includes('/codeceptjs/lib/')) files.set(name, Buffer.from(content.toString().replaceAll('process.versions.bun', 'process.versions.bloodcept')))
// Projects still import the loaders and call them: every entry they have is here, and turning one on changes nothing.
const loaders = {
  tsx: {
    index: '', esm: '', cjs: '', preflight: '', 'suppress-warnings': '', 'patch-repl': '',
    'esm/api': `
const { pathToFileURL } = require('url')
const load = (spec, from) => {
  const parent = String((from && from.parentURL) || from)
  return import(/^\\.{0,2}\\//.test(spec) ? new URL(spec, parent.startsWith('/') ? pathToFileURL(parent) : parent).href : spec)
}
exports.tsImport = load
exports.register = () => {
  const unregister = async () => {}
  return Object.assign(unregister, { import: load, unregister })
}`,
    'cjs/api': `
const { createRequire } = require('module')
const load = (id, from) => createRequire(from)(id)
load.resolve = (id, from, options) => createRequire(from).resolve(id, options)
load.cache = require.cache
exports.require = load
exports.register = () => {
  const unregister = () => {}
  return Object.assign(unregister, { require: load, resolve: load.resolve, unregister })
}`,
  },
  'ts-node': {
    index: `
const service = { enabled: () => false, ignored: () => true, compile: code => code }
exports.register = exports.create = () => service`,
    esm: '', 'esm/transpile-only': '', register: '', 'register/files': '', 'register/transpile-only': '', 'register/type-check': '',
  },
}
for (const [name, entries] of Object.entries(loaders)) {
  for (const [file, source] of Object.entries(entries)) add('node_modules/' + name + '/' + file + '.js', source)
  add('node_modules/' + name + '/package.json', JSON.stringify({ name, version: '0.0.0-bloodcept', main: 'index.js', type: 'commonjs' }))
}
for (const file of replaced) add('node_modules/codeceptjs/' + file, fs.readFileSync(path.join(overrides, 'codeceptjs', file)))
for (const name of instead) {
  add('node_modules/' + name + '/index.js', fs.readFileSync(path.join(overrides, 'modules', name + '.js')))
  add('node_modules/' + name + '/package.json', JSON.stringify({ name, version: '0.0.0-bloodcept', main: 'index.js', type: 'commonjs' }))
}

// What a release has to say about whose code is in it.
const licences = dir => fs.readdirSync(dir).filter(name => /^(licen[cs]e|copying|notice)/i.test(name) && fs.statSync(path.join(dir, name)).isFile()).map(name => fs.readFileSync(path.join(dir, name), 'utf8').trim())
const notices = ['LICENSE', 'THIRD-PARTY.md', 'UNICODE-LICENSE.txt', 'pkg/fonts/OFL.txt', 'pkg/avif/NOTICE', 'pkg/webcrypto/LICENSE', 'packaging/blood-notices.md'].map(file => [file, [fs.readFileSync(path.join(options.browser, file), 'utf8').trim()]])
for (const dir of [codecept, ...[...used].sort()]) {
  const { name, version, license } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json')))
  const texts = licences(dir)
  notices.push([name + ' ' + version, texts.length ? texts : ['Licence: ' + (license && license.type ? license.type : license)]])
}
const typescript = fs.readFileSync(path.join(here, '../out/typescript/NOTICES.txt'), 'utf8')
fs.writeFileSync(options.notices, notices.map(([title, texts]) => '======== ' + title + ' ========\n\n' + texts.join('\n\n')).join('\n\n\n') + '\n\n\n' + typescript)

const data = []
const index = []
let offset = 0
for (const [name, content] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
  data.push(content)
  index.push(name + '\t' + offset + '\t' + content.length + '\n')
  offset += content.length
}
const list = Buffer.from(index.join(''))
const tail = Buffer.alloc(32)
tail.writeBigUInt64LE(BigInt(offset + list.length + 32), 0)
tail.writeBigUInt64LE(BigInt(offset), 8)
tail.writeBigUInt64LE(BigInt(list.length), 16)
tail.write('BLDCEPT1', 24)
const archive = Buffer.concat([...data, list, tail])
fs.writeFileSync(options.archive, archive)
console.log(files.size + ' files, ' + (archive.length / 1e6).toFixed(1) + ' MB: ' + options.archive)
if (fs.existsSync(options.core)) {
  fs.writeFileSync(options.out + '.new', Buffer.concat([fs.readFileSync(options.core), archive]), { mode: 0o755 })
  fs.renameSync(options.out + '.new', options.out)
  console.log((fs.statSync(options.out).size / 1e6).toFixed(1) + ' MB: ' + options.out)
}
