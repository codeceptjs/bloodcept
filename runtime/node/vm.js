const { blood } = internal
const evaluate = (code, options) => (0, eval)(String(code))
const within = (code, scope) => {
  const names = Object.keys(scope || {})
  return blood.compile('(function (__s) { with (__s) { return eval(' + JSON.stringify(String(code)) + ') } })', 'vm.js')(scope || {})
}
class Script {
  constructor(code, options) { this.code = code; this.options = options }
  runInThisContext() { return evaluate(this.code) }
  runInNewContext(scope) { return within(this.code, scope) }
  runInContext(scope) { return within(this.code, scope) }
}
module.exports = {
  Script, runInThisContext: evaluate, runInNewContext: within, runInContext: within, createContext: (scope = {}) => scope, isContext: () => true, constants: {},
  compileFunction: (code, params = [], options) => blood.compile('(function (' + params.join(',') + ') {' + code + '\n})', (options && options.filename) || 'vm.js'),
}
