const { blood } = internal
class AsyncLocalStorage {
  getStore() {
    const context = blood.context()
    return context instanceof Map ? context.get(this) : undefined
  }
  run(store, fn, ...args) {
    const before = blood.context()
    blood.setContext(new Map(before instanceof Map ? before : []).set(this, store))
    try {
      return fn(...args)
    } finally {
      blood.setContext(before)
    }
  }
  exit(fn, ...args) { return this.run(undefined, fn, ...args) }
  enterWith(store) {
    const before = blood.context()
    blood.setContext(new Map(before instanceof Map ? before : []).set(this, store))
  }
  disable() {}
  static bind(fn) { return AsyncResource.bind(fn) }
  static snapshot() {
    const context = blood.context()
    return (fn, ...args) => within(context, fn, undefined, args)
  }
}
const within = (context, fn, self, args) => {
  const before = blood.context()
  blood.setContext(context)
  try {
    return fn.apply(self, args)
  } finally {
    blood.setContext(before)
  }
}
class AsyncResource {
  constructor(type) {
    this.type = type
    this.context = blood.context()
  }
  runInAsyncScope(fn, self, ...args) { return within(this.context, fn, self, args) }
  bind(fn) { return (...args) => this.runInAsyncScope(fn, undefined, ...args) }
  emitDestroy() { return this }
  asyncId() { return 1 }
  triggerAsyncId() { return 0 }
  static bind(fn, type) { return new AsyncResource(type).bind(fn) }
}
module.exports = { AsyncLocalStorage, AsyncResource, createHook: () => ({ enable() { return this }, disable() { return this } }), executionAsyncId: () => 1, triggerAsyncId: () => 0, executionAsyncResource: () => ({}) }
