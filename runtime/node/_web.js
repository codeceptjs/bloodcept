const { blood, http: wire } = internal
const { randomFillSync, randomUUID, webcrypto } = require('crypto')
const started = blood.now()
const origin = Date.now()

// The engine's Response takes no address: what only fetch knows is put on the object.
const answered = (response, url, redirected) => Object.defineProperties(response, {
  url: { value: url }, redirected: { value: redirected },
  clone: { value: () => answered(Response.prototype.clone.call(response), url, redirected) },
})
async function* bytesOf(body) { for await (const chunk of body) yield new Uint8Array(Buffer.from(chunk)) }

const fetch = async (input, init) => {
  const body = init && init.body
  if (body && body[Symbol.asyncIterator] && !(body instanceof ReadableStream)) init = { ...init, body: ReadableStream.from(bytesOf(body)), duplex: 'half' }
  const request = new Request(input, init)
  const { signal, url } = request
  if (signal.aborted) throw signal.reason
  if (url.startsWith('data:')) {
    const [, type, base64, text] = url.match(/^data:([^,]*?)(;base64)?,(.*)$/s)
    return answered(new Response(Buffer.from(decodeURIComponent(text), base64 ? 'base64' : 'utf8'), { headers: { 'content-type': type || 'text/plain;charset=US-ASCII' } }), url, false)
  }
  const sent = Buffer.from(await request.arrayBuffer())
  if (!request.headers.has('user-agent')) request.headers.set('user-agent', 'node')
  if (!request.headers.has('accept')) request.headers.set('accept', '*/*')
  return new Promise((resolve, reject) => {
    const stop = () => { wire.abort(id); reject(signal.reason) }
    const id = wire.start({ url, method: request.method, headers: [...request.headers], redirect: request.redirect, timeout: 0 }, sent.length ? sent : undefined, (error, head, bytes) => {
      signal.removeEventListener('abort', stop)
      if (error !== undefined && error !== null) reject(new TypeError('fetch failed', { cause: require('http')._failure(error, new URL(url).hostname) }))
      else resolve(answered(new Response([204, 205, 304].includes(head.status) ? null : bytes || null, head), head.url || url, !!head.redirected))
    })
    signal.addEventListener('abort', stop, { once: true })
  })
}

const marks = new Map()
const performance = {
  timeOrigin: origin, now: () => blood.now() - started,
  mark(name) { const entry = { name, entryType: 'mark', startTime: performance.now(), duration: 0 }; marks.set(name, entry); return entry },
  measure(name, from, to) { const start = marks.has(from) ? marks.get(from).startTime : 0; const end = marks.has(to) ? marks.get(to).startTime : performance.now(); return { name, entryType: 'measure', startTime: start, duration: end - start } },
  clearMarks() { marks.clear() }, clearMeasures() {}, getEntries: () => [...marks.values()], getEntriesByName: name => (marks.has(name) ? [marks.get(name)] : []), getEntriesByType: () => [], timerify: fn => fn,
  eventLoopUtilization: () => ({ idle: 0, active: 0, utilization: 0 }), toJSON: () => ({ timeOrigin: origin }),
}
const checked = (text, valid) => {
  if (!valid.test(text)) throw new DOMException('Invalid character', 'InvalidCharacterError')
  return String(text)
}
module.exports = {
  fetch, performance,
  crypto: { getRandomValues: randomFillSync, randomUUID, subtle: webcrypto.subtle },
  atob: text => blood.latin1(Buffer.from(checked(text, /^[\w+/\s]*[=\s]*$/), 'base64')), btoa: text => Buffer.from(checked(text, /^[\0-\xff]*$/), 'latin1').toString('base64'),
  navigator: { userAgent: 'Node.js/22', hardwareConcurrency: 4, language: 'en-US', languages: ['en-US'], platform: internal.info.platform === 'darwin' ? 'MacIntel' : 'linux' },
}
