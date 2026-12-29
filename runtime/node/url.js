const { toUrl, toPath } = internal
const legacy = require('bloodcept:url')
const path = require('path')
module.exports = {
  ...legacy,
  URL: globalThis.URL,
  URLSearchParams: globalThis.URLSearchParams,
  fileURLToPath(url) {
    const text = String(url)
    if (!text.startsWith('file:')) throw Object.assign(new TypeError('The URL must be of scheme file'), { code: 'ERR_INVALID_URL_SCHEME' })
    return toPath(text.replace(/^file:(?:\/\/localhost)?(?=\/(?!\/))/, 'file://'))
  },
  pathToFileURL(file) {
    const whole = path.resolve(file)
    return new URL(toUrl(file.endsWith('/') && whole !== '/' ? whole + '/' : whole))
  },
  format(value, options) {
    if (!(value instanceof URL)) return legacy.format(value)
    const copy = new URL(value.href)
    if (options && options.fragment === false) copy.hash = ''
    if (options && options.search === false) copy.search = ''
    if (options && options.auth === false) copy.username = copy.password = ''
    return copy.href
  },
  urlToHttpOptions: url => ({ protocol: url.protocol, hostname: url.hostname.replace(/^\[|\]$/g, ''), hash: url.hash, search: url.search, pathname: url.pathname, path: url.pathname + url.search, href: url.href, port: url.port === '' ? undefined : +url.port }),
  domainToASCII: name => { try { return new URL('http://' + name).hostname } catch { return '' } },
  domainToUnicode: name => name,
}
