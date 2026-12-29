const { timerApi } = internal
const abortable = (options, begin) =>
  new Promise((resolve, reject) => {
    const signal = options && options.signal
    const stop = () => reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError', code: 'ABORT_ERR', cause: signal.reason }))
    if (signal && signal.aborted) return stop()
    const cancel = begin(resolve)
    if (signal) signal.addEventListener('abort', () => { cancel(); stop() }, { once: true })
  })
const wait = (ms, value, options) => abortable(options, done => {
  const t = timerApi.setTimeout(done, ms, value)
  if (options && options.ref === false) t.unref()
  return () => t.close()
})
module.exports = {
  setTimeout: wait,
  setImmediate: (value, options) => abortable(options, done => { const t = timerApi.setImmediate(done, value); return () => timerApi.clearImmediate(t) }),
  async *setInterval(ms, value) { for (;;) { await wait(ms); yield value } },
  scheduler: { wait: (ms, options) => wait(ms, undefined, options), yield: () => module.exports.setImmediate() },
}
