const api = require('bloodcept:querystring')
module.exports = { ...api, escape: encodeURIComponent, unescape: decodeURIComponent }
