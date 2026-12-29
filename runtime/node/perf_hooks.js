const { performance } = require('bloodcept:web')
module.exports = { ...require('bloodcept:unenv_perf_hooks'), performance, PerformanceObserver: class { observe() {} disconnect() {} } }
