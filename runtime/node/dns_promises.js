const { lookup } = require('dns')
module.exports = { ...require('bloodcept:unenv_dns_promises'), lookup: (host, options) => new Promise((resolve, reject) => lookup(host, options || {}, (err, address, family) => (err ? reject(err) : resolve(options && options.all ? address : { address, family })))) }
