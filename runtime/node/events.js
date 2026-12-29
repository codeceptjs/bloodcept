module.exports = require('bloodcept:events')
const EventEmitter = module.exports
if (!EventEmitter.captureRejectionSymbol) EventEmitter.captureRejectionSymbol = Symbol.for('nodejs.rejection')
if (!EventEmitter.errorMonitor) EventEmitter.errorMonitor = Symbol('events.errorMonitor')
EventEmitter.setMaxListeners = () => {}
EventEmitter.getEventListeners = (target, name) => (target.listeners ? target.listeners(name) : [])
EventEmitter.getMaxListeners = target => (target.getMaxListeners ? target.getMaxListeners() : 10)
EventEmitter.addAbortListener = (signal, fn) => {
  signal.addEventListener('abort', fn, { once: true })
  return { [Symbol.dispose]() { signal.removeEventListener('abort', fn) } }
}
EventEmitter.EventEmitterAsyncResource = EventEmitter
EventEmitter.on = async function* (emitter, name) {
  const queue = []
  let wake
  const push = (...args) => {
    queue.push(args)
    if (wake) wake()
  }
  emitter.on(name, push)
  try {
    for (;;) {
      while (queue.length) yield queue.shift()
      await new Promise(resolve => (wake = resolve))
    }
  } finally {
    emitter.off(name, push)
  }
}
