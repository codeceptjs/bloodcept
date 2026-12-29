const assert = require('bloodcept:assert')
if (!assert.match) assert.match = (text, re, message) => { if (!re.test(text)) assert.fail(message || 'The input did not match the regular expression ' + re + '. Input:\n\n' + require('util').inspect(text) + '\n') }
if (!assert.doesNotMatch) assert.doesNotMatch = (text, re, message) => { if (re.test(text)) assert.fail(message || 'The input was expected to not match the regular expression ' + re + '. Input:\n\n' + require('util').inspect(text) + '\n') }
module.exports = assert
