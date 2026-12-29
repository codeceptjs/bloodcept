const { blood, sys } = internal
const bytesOf = (data, encoding) => (typeof data === 'string' ? Buffer.from(data, encoding) : data instanceof Uint8Array ? data : Buffer.from(data.buffer || data))
class Hash {
  constructor(name, key) {
    this.name = name.toLowerCase().replace('-', '')
    this.key = key
    this.parts = []
    this.done = false
  }
  update(data, encoding) {
    if (this.done) throw Object.assign(new Error('Digest already called'), { code: 'ERR_CRYPTO_HASH_FINALIZED' })
    this.parts.push(bytesOf(data, encoding))
    return this
  }
  digest(encoding) {
    this.done = true
    const all = this.parts.length === 1 ? this.parts[0] : Buffer.concat(this.parts)
    const out = Buffer.from((this.key === undefined ? blood.hash(this.name, all) : mac(this.name, this.key, all)).buffer)
    return encoding && encoding !== 'buffer' ? out.toString(encoding) : out
  }
  copy() { return Object.assign(new Hash(this.name, this.key), { parts: [...this.parts] }) }
}
const mac = (name, key, data) => {
  const size = name === 'sha512' ? 128 : 64
  if (key.length > size) key = blood.hash(name, key)
  const pad = byte => { const out = Buffer.alloc(size, byte); for (let i = 0; i < key.length; i++) out[i] ^= key[i]; return out }
  return blood.hash(name, Buffer.concat([pad(0x5c), blood.hash(name, Buffer.concat([pad(0x36), data]))]))
}
const randomBytes = (size, done) => {
  const out = size ? Buffer.from(sys.random(size).buffer) : Buffer.alloc(0)
  if (done) return void queueMicrotask(() => done(null, out))
  return out
}
const randomUUID = () => {
  const b = randomBytes(16)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = b.toString('hex')
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20)
}
const randomFillSync = (target, offset = 0, size) => {
  const view = new Uint8Array(target.buffer || target, (target.byteOffset || 0) + offset, size === undefined ? target.byteLength - offset : size)
  for (let i = 0; i < view.length; i += 65536) view.set(sys.random(Math.min(65536, view.length - i)), i)
  return target
}
const missing = name => () => { throw new Error('crypto.' + name + ' is not supported by bloodcept') }
module.exports = {
  Hash, createHash: name => new Hash(name), createHmac: (name, key) => new Hash(name, bytesOf(key)), hash: (name, data, encoding = 'hex') => new Hash(name).update(data).digest(encoding),
  randomBytes, randomUUID, randomFillSync, randomFill: (target, ...rest) => { const done = rest.pop(); queueMicrotask(() => done(null, randomFillSync(target, ...rest))) },
  randomInt(min, max, done) {
    if (typeof max === 'function') [max, done] = [undefined, max]
    if (max === undefined) [min, max] = [0, min]
    const value = min + Math.floor((randomBytes(6).readUIntBE(0, 6) / 2 ** 48) * (max - min))
    if (done) return void queueMicrotask(() => done(null, value))
    return value
  },
  getHashes: () => ['md5', 'sha1', 'sha256', 'sha512'], getCiphers: () => [], getRandomValues: randomFillSync,
  timingSafeEqual(a, b) {
    if (a.length !== b.length) throw new RangeError('Input buffers must have the same byte length')
    let diff = 0
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
    return diff === 0
  },
  webcrypto: { getRandomValues: randomFillSync, randomUUID, subtle: { digest: async (name, data) => { const out = blood.hash((name.name || name).toLowerCase().replace('-', ''), bytesOf(data)); return out.buffer } } },
  constants: {},
}
for (const name of ['createCipheriv', 'createDecipheriv', 'createSign', 'createVerify', 'createPrivateKey', 'createPublicKey', 'createSecretKey', 'generateKeyPairSync', 'pbkdf2', 'pbkdf2Sync', 'scrypt', 'scryptSync', 'sign', 'verify', 'publicEncrypt', 'privateDecrypt']) module.exports[name] = missing(name)
