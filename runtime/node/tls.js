// unenv answers these with a socket on which nothing ever happens: a test would wait for it for good.
const fail = name => () => { throw new Error('tls.' + name + ' is not supported by bloodcept') }
module.exports = { ...require('bloodcept:unenv_tls'), connect: fail('connect'), createServer: fail('createServer') }
