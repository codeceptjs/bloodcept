const { inspect, format, formatWithOptions } = require('bloodcept:inspect')
const tag = value => Object.prototype.toString.call(value).slice(8, -1)
const is = (...tags) => value => value !== null && typeof value === 'object' && tags.includes(tag(value))
const AsyncFunction = (async () => {}).constructor
const GeneratorFunction = function* () {}.constructor

const types = {
  isPromise: is('Promise'), isRegExp: is('RegExp'), isDate: is('Date'), isMap: is('Map'), isSet: is('Set'), isWeakMap: is('WeakMap'), isWeakSet: is('WeakSet'), isWeakRef: is('WeakRef'),
  isMapIterator: is('Map Iterator'), isSetIterator: is('Set Iterator'), isGeneratorObject: is('Generator', 'AsyncGenerator'), isArgumentsObject: is('Arguments'),
  isArrayBuffer: is('ArrayBuffer'), isSharedArrayBuffer: is('SharedArrayBuffer'), isAnyArrayBuffer: is('ArrayBuffer', 'SharedArrayBuffer'), isDataView: is('DataView'),
  isNumberObject: is('Number'), isStringObject: is('String'), isBooleanObject: is('Boolean'), isSymbolObject: is('Symbol'), isBigIntObject: is('BigInt'),
  isBoxedPrimitive: is('Number', 'String', 'Boolean', 'Symbol', 'BigInt'), isModuleNamespaceObject: is('Module'),
  isNativeError: value => value instanceof Error || is('Error', 'DOMException')(value),
  isTypedArray: value => ArrayBuffer.isView(value) && !(value instanceof DataView),
  isArrayBufferView: value => ArrayBuffer.isView(value),
  isAsyncFunction: value => typeof value === 'function' && (value instanceof AsyncFunction || tag(value) === 'AsyncFunction'),
  isGeneratorFunction: value => typeof value === 'function' && /GeneratorFunction$/.test(tag(value)),
  isProxy: () => false, isExternal: () => false, isKeyObject: () => false, isCryptoKey: () => false,
}
for (const name of ['Uint8Array', 'Uint8ClampedArray', 'Uint16Array', 'Uint32Array', 'Int8Array', 'Int16Array', 'Int32Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array']) types['is' + name] = value => ArrayBuffer.isView(value) && value[Symbol.toStringTag] === name

const custom = Symbol.for('nodejs.util.promisify.custom')
const promisify = fn => {
  if (typeof fn !== 'function') throw Object.assign(new TypeError('The "original" argument must be of type function'), { code: 'ERR_INVALID_ARG_TYPE' })
  if (fn[custom]) return fn[custom]
  function promised(...args) {
    return new Promise((resolve, reject) => fn.call(this, ...args, (err, ...values) => (err ? reject(err) : resolve(values[0]))))
  }
  Object.setPrototypeOf(promised, Object.getPrototypeOf(fn))
  return Object.defineProperties(promised, Object.getOwnPropertyDescriptors(fn))
}
promisify.custom = custom
const wait = require('timers')
Object.defineProperty(wait.setTimeout, custom, { get: () => require('timers/promises').setTimeout })
Object.defineProperty(wait.setImmediate, custom, { get: () => require('timers/promises').setImmediate })

const debuglog = section => {
  const on = new RegExp('(^|,)' + section + '(,|$)', 'i').test(process.env.NODE_DEBUG || '')
  return Object.assign((...args) => { if (on) process.stderr.write(section.toUpperCase() + ' ' + process.pid + ': ' + format(...args) + '\n') }, { enabled: on })
}
const ANSI = /[\x1b\x9b][[\]()#;?]*(?:(?:(?:(?:;[-a-zA-Z\d/#&.:=?%@~_]+)*|[a-zA-Z\d]+(?:;[-a-zA-Z\d/#&.:=?%@~_]*)*)?(?:\x07|\x1b\\))|(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g

module.exports = {
  inspect, format, formatWithOptions, types, promisify, debuglog, debug: debuglog,
  inherits(ctor, parent) {
    Object.defineProperty(ctor, 'super_', { value: parent, writable: true, configurable: true })
    Object.setPrototypeOf(ctor.prototype, parent.prototype)
  },
  callbackify: fn => function (...args) {
    const done = args.pop()
    fn.apply(this, args).then(value => process.nextTick(done, null, value), err => process.nextTick(done, err || Object.assign(new Error('Promise was rejected with a falsy value'), { reason: err })))
  },
  deprecate(fn, message, code) {
    let told = false
    return Object.setPrototypeOf(function (...args) {
      if (!told && !process.noDeprecation) {
        told = true
        process.emitWarning(message, 'DeprecationWarning', code)
      }
      return new.target ? Reflect.construct(fn, args, new.target) : fn.apply(this, args)
    }, fn)
  },
  isDeepStrictEqual(a, b) {
    try {
      require('assert').deepStrictEqual(a, b)
      return true
    } catch {
      return false
    }
  },
  stripVTControlCharacters: text => String(text).replace(ANSI, ''),
  styleText(style, text) {
    for (const name of [style].flat()) {
      const pair = inspect.colors[name]
      if (pair) text = '\x1b[' + pair[0] + 'm' + text + '\x1b[' + pair[1] + 'm'
    }
    return text
  },
  parseArgs: config => require('bloodcept:parseargs').parseArgs(config),
  toUSVString: text => String(text).toWellFormed(),
  getSystemErrorName: errno => (Object.entries(require('os').constants.errno).find(([, code]) => code === -errno) || [])[0],
  aborted: signal => new Promise(resolve => signal.addEventListener('abort', resolve, { once: true })),
  TextEncoder: globalThis.TextEncoder, TextDecoder: globalThis.TextDecoder,
  isArray: Array.isArray, isRegExp: types.isRegExp, isDate: types.isDate, isError: types.isNativeError,
  isBoolean: v => typeof v === 'boolean', isNull: v => v === null, isNullOrUndefined: v => v === null || v === undefined, isNumber: v => typeof v === 'number', isString: v => typeof v === 'string',
  isSymbol: v => typeof v === 'symbol', isUndefined: v => v === undefined, isObject: v => v !== null && typeof v === 'object', isFunction: v => typeof v === 'function', isPrimitive: v => v === null || (typeof v !== 'object' && typeof v !== 'function'),
  isBuffer: v => Buffer.isBuffer(v),
}

// The engine's own classes keep what they hold inside: shown the way Node shows its.
const show = (name, read) => Object.defineProperty(globalThis[name].prototype, inspect.custom, { configurable: true, writable: true, value(depth, options) { return name + ' ' + inspect(read(this), options) } })
for (const name of ['Headers', 'URLSearchParams', 'FormData']) show(name, list => Object.fromEntries(list))
for (const name of ['Request', 'Response', 'Blob', 'AbortSignal']) {
  const getters = Object.entries(Object.getOwnPropertyDescriptors(globalThis[name].prototype)).filter(([, d]) => d.get).map(([key]) => key)
  show(name, value => Object.fromEntries(getters.map(key => [key, value[key]])))
}
