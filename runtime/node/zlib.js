const { blood } = internal
const { Transform } = require('stream')
const bytesOf = data => (typeof data === 'string' ? Buffer.from(data) : data)
const own = bytes => Buffer.from(bytes.buffer)
const HEAD = Buffer.from([31, 139, 8, 0, 0, 0, 0, 0, 0, 255])
let table
const crc32 = (data, from = 0) => {
  if (!table) table = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n })
  let c = ~from
  for (const byte of bytesOf(data)) c = table[(c ^ byte) & 255] ^ (c >>> 8)
  return ~c >>> 0
}
const gzipSync = data => {
  data = bytesOf(data)
  const tail = Buffer.alloc(8)
  tail.writeUInt32LE(crc32(data), 0)
  tail.writeUInt32LE(data.length >>> 0, 4)
  return Buffer.concat([HEAD, blood.zip('deflateRaw', data), tail])
}
const gunzipSync = data => {
  data = bytesOf(data)
  if (data[0] !== 31 || data[1] !== 139) throw Object.assign(new Error('incorrect header check'), { code: 'Z_DATA_ERROR', errno: -3 })
  let at = 10
  if (data[3] & 4) at += 2 + data[at] + data[at + 1] * 256
  for (const flag of [8, 16]) if (data[3] & flag) while (data[at++] !== 0);
  if (data[3] & 2) at += 2
  return own(blood.zip('inflateRaw', data.subarray(at, data.length - 8)))
}
const sync = {
  gzip: gzipSync, gunzip: gunzipSync,
  deflate: data => own(blood.zip('deflate', bytesOf(data))), inflate: data => own(blood.zip('inflate', bytesOf(data))),
  deflateRaw: data => own(blood.zip('deflateRaw', bytesOf(data))), inflateRaw: data => own(blood.zip('inflateRaw', bytesOf(data))),
  unzip: data => (bytesOf(data)[0] === 31 ? gunzipSync(data) : sync.inflate(data)),
  brotliCompress() { throw new Error('zlib.brotliCompress is not supported by bloodcept') }, brotliDecompress() { throw new Error('zlib.brotliDecompress is not supported by bloodcept') },
}
const { zlib: constants } = require('bloodcept:machine')
module.exports = { constants, crc32, ...constants }
for (const name in sync) {
  const run = sync[name]
  module.exports[name + 'Sync'] = run
  module.exports[name] = (data, options, done) => {
    if (typeof options === 'function') done = options
    let out
    try {
      out = run(data)
    } catch (err) {
      return void internal.timerApi.setImmediate(done, err)
    }
    internal.timerApi.setImmediate(done, null, out)
  }
  const Class = name[0].toUpperCase() + name.slice(1)
  module.exports[Class] = class extends Transform {
    constructor() {
      const parts = []
      super({
        transform(chunk, encoding, next) { parts.push(typeof chunk === 'string' ? Buffer.from(chunk, encoding) : chunk); next() },
        flush(next) {
          try {
            this.push(run(Buffer.concat(parts)))
            next()
          } catch (err) {
            next(err)
          }
        },
      })
    }
    close() { this.destroy() }
  }
  module.exports['create' + Class] = () => new module.exports[Class]()
}
