const lookup = (host, options, done) => {
  if (typeof options === 'function') [options, done] = [{}, options]
  const { isIP } = require('net')
  const address = host === 'localhost' ? '127.0.0.1' : isIP(host) ? host : null
  internal.timerApi.setImmediate(() => address ? (options && options.all ? done(null, [{ address, family: isIP(address) }]) : done(null, address, isIP(address))) : done(Object.assign(new Error('getaddrinfo ENOTFOUND ' + host), { code: 'ENOTFOUND', hostname: host })))
}
module.exports = { ...require('bloodcept:unenv_dns'), lookup, get promises() { return require('dns/promises') } }
