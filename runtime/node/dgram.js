// unenv answers these with a socket on which nothing ever happens: a test would wait for it for good.
const fail = name => () => { throw new Error('dgram.' + name + ' is not supported by bloodcept') }
module.exports = { ...require('bloodcept:unenv_dgram'), createSocket: fail('createSocket') }
