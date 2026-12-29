class Channel {
  constructor(name) { this.name = name; this.list = [] }
  get hasSubscribers() { return this.list.length > 0 }
  subscribe(fn) { this.list.push(fn) }
  unsubscribe(fn) { const at = this.list.indexOf(fn); if (at >= 0) this.list.splice(at, 1); return at >= 0 }
  publish(message) { for (const fn of [...this.list]) fn(message, this.name) }
  bindStore() {}
  unbindStore() {}
  runStores(data, fn, self, ...args) { this.publish(data); return fn.apply(self, args) }
}
const channels = new Map()
const channel = name => { if (!channels.has(name)) channels.set(name, new Channel(name)); return channels.get(name) }
const tracingChannel = name => {
  const all = Object.fromEntries(['start', 'end', 'asyncStart', 'asyncEnd', 'error'].map(k => [k, channel('tracing:' + name + ':' + k)]))
  return { ...all, hasSubscribers: false, subscribe() {}, unsubscribe() {}, traceSync: (fn, c, self, ...args) => fn.apply(self, args), tracePromise: (fn, c, self, ...args) => fn.apply(self, args), traceCallback: (fn, p, c, self, ...args) => fn.apply(self, args) }
}
module.exports = { channel, hasSubscribers: name => channel(name).hasSubscribers, subscribe: (name, fn) => channel(name).subscribe(fn), unsubscribe: (name, fn) => channel(name).unsubscribe(fn), tracingChannel, Channel }
