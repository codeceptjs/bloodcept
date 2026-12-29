const { blood } = internal
const api = require('bloodcept:buffer')
const { Buffer } = api
const { from, byteLength } = Buffer
const { toString } = Buffer.prototype
const own = bytes => Object.setPrototypeOf(bytes, Buffer.prototype)
const kind = encoding => (encoding === undefined || encoding === null ? 'utf8' : String(encoding).toLowerCase())
Buffer.from = (value, encoding, length) => {
  if (typeof value === 'string') {
    const name = kind(encoding)
    if (name === 'utf8' || name === 'utf-8') return own(blood.encode(value))
    if (name === 'base64' || name === 'base64url') {
      const text = value.replace(/[^A-Za-z0-9+/_-]/g, '').replace(/-/g, '+').replace(/_/g, '/')
      const whole = text.length % 4 === 1 ? text.slice(0, -1) : text
      return own(blood.unbase64(whole + '='.repeat((4 - (whole.length % 4)) % 4)))
    }
  }
  return from(value, encoding, length)
}
Buffer.byteLength = (value, encoding) => {
  if (typeof value === 'string' && /^(utf-?8)$/.test(kind(encoding))) return blood.encode(value).length
  return byteLength(value, encoding === 'base64url' ? 'base64' : encoding)
}
Buffer.prototype.toString = function (encoding, start, end) {
  const name = kind(encoding)
  const part = start === undefined && end === undefined ? this : this.subarray(start, end)
  if (name === 'utf8' || name === 'utf-8') return blood.utf8(part)
  if (name === 'base64') return blood.base64(part)
  if (name === 'base64url') return blood.base64(part).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  if (name === 'latin1' || name === 'binary') return blood.latin1(part)
  return toString.call(this, encoding, start, end)
}
const { isEncoding } = Buffer
Buffer.isEncoding = name => isEncoding(name) || String(name).toLowerCase() === 'base64url'
module.exports = {
  ...api, Buffer, Blob: globalThis.Blob, File: globalThis.File, constants: { MAX_LENGTH: api.kMaxLength, MAX_STRING_LENGTH: 536870888 }, kStringMaxLength: 536870888,
  atob: text => blood.latin1(Buffer.from(text, 'base64')), btoa: text => Buffer.from(text, 'latin1').toString('base64'),
  isUtf8: bytes => !blood.utf8(bytes).includes(String.fromCharCode(0xfffd)), isAscii: bytes => bytes.every(b => b < 128),
}
