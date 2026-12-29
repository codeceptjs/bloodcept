import fs from 'fs'
import CDPBrowser from './CDPBrowser.js'
import CDPConnection from './extras/CDPConnection.js'
import Locator from '../locator.js'
import ElementNotFound from './errors/ElementNotFound.js'
import { equals } from '../assert/equal.js'
import { includes as stringIncludes } from '../assert/include.js'
import CDPElementHandle from './extras/CDPElementHandle.js'
import Popup from './extras/Popup.js'
import pageOf from './extras/BloodPage.js'
import output from '../output.js'

const KEYS = {
  Enter: [13, 'Enter', '\r'], Tab: [9, 'Tab', '\t'], Space: [32, 'Space', ' ', ' '], Backspace: [8, 'Backspace'], Delete: [46, 'Delete'], Escape: [27, 'Escape'], Home: [36, 'Home'], End: [35, 'End'],
  PageUp: [33, 'PageUp'], PageDown: [34, 'PageDown'], ArrowLeft: [37, 'ArrowLeft'], ArrowUp: [38, 'ArrowUp'], ArrowRight: [39, 'ArrowRight'], ArrowDown: [40, 'ArrowDown'], Insert: [45, 'Insert'],
  Shift: [16, 'ShiftLeft'], Control: [17, 'ControlLeft'], Alt: [18, 'AltLeft'], Meta: [91, 'MetaLeft'],
}
const ALIASES = {
  Ctrl: 'Control', ControlLeft: 'Control', ControlRight: 'Control', ShiftLeft: 'Shift', ShiftRight: 'Shift', AltLeft: 'Alt', AltRight: 'Alt', Option: 'Alt', Command: 'Meta', Cmd: 'Meta', MetaLeft: 'Meta', MetaRight: 'Meta',
  CommandOrControl: 'Control', CmdOrCtrl: 'Control', ControlOrMeta: 'Control', Return: 'Enter', NumpadEnter: 'Enter', Esc: 'Escape', Del: 'Delete', ' ': 'Space', Spacebar: 'Space',
  Left: 'ArrowLeft', Right: 'ArrowRight', Up: 'ArrowUp', Down: 'ArrowDown', 'Left arrow': 'ArrowLeft', 'Right arrow': 'ArrowRight', 'Up arrow': 'ArrowUp', 'Down arrow': 'ArrowDown', 'Page Up': 'PageUp', 'Page Down': 'PageDown',
}
const MODIFIERS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 }

const IGNORED = ['video', 'trace', 'recordVideo', 'recordHar', 'bypassCSP', 'storageState', 'electron', 'chromium.browserWSEndpoint', 'chromium.cdpConnection']
const GONE = /Cannot find context with specified id/i

const describeKey = name => {
  name = ALIASES[name] || name
  const known = KEYS[name]
  if (known) return { key: known[3] || name, windowsVirtualKeyCode: known[0], code: known[1], text: known[2] }
  if (/^F\d+$/.test(name)) return { key: name, code: name, windowsVirtualKeyCode: 111 + +name.slice(1) }
  const upper = name.toUpperCase()
  const code = /^[A-Z]$/.test(upper) ? 'Key' + upper : /^\d$/.test(name) ? 'Digit' + name : ''
  return { key: name, text: name, code, windowsVirtualKeyCode: /^[A-Z0-9]$/.test(upper) ? upper.charCodeAt(0) : 0 }
}

/**
 * The browser inside the bloodcept binary, driven the way the other DevTools helpers drive theirs.
 */
class BloodBrowser extends CDPBrowser {
  constructor(config) {
    super(config)
    this.held = new Set()
    this.contextId = undefined
    this._main = null
    this._adopted = null
    this.frames = []
    this.pages = new Map()
    this.contexts = new Map()
    this.popup = new Popup(null, this.options.defaultPopupAction || 'accept')
    this.logs = []
    this.listeners = []
    this.ignored = IGNORED.filter(path => path.split('.').reduce((at, key) => at && at[key], config || {}))
    this._engineReported = true
    Object.assign(this.capabilities, { layout: 'real', screenshot: true, video: true, xpath: 'native', innerText: 'native' }, config.capabilities)
    if (this.options.input === 'auto') this.options.input = 'cdp'
  }

  static seconds(config, defaults) {
    const out = { ...defaults, ...config }
    for (const name of ['waitForTimeout', 'getPageTimeout']) out[name] = out[name] / 1000
    delete out.endpoint
    return out
  }

  async _connect() {
    if (this.ignored.length) output.print(`${this.constructor.name} in bloodcept has no ${this.ignored.join(', ')}: ignored`)
    this.ignored = []
    this.cdp = new CDPConnection('bloodcept:', { timeout: this.options.getPageTimeout * 1000 })
    await this.cdp.connect()
    this.cdp.on('Fetch.requestPaused', (params, sessionId) => this._onRequestPaused(params, sessionId))
    this.cdp.on('Fetch.authRequired', ({ requestId }, sessionId) => {
      const { username, password } = this.options.basicAuth
      this.cdp.send('Fetch.continueWithAuth', { requestId, authChallengeResponse: { response: 'ProvideCredentials', username, password } }, sessionId).catch(err => this.debugSection('basicAuth', err.message))
    })
    this.cdp.on('Runtime.executionContextCreated', ({ context }, sessionId) => {
      if (context.auxData?.isDefault) this.contexts.set(sessionId + ' ' + context.auxData.frameId, context.id)
    })
    this.cdp.on('Runtime.consoleAPICalled', params => this.logs.push(this._logEntry(params)))
    for (const method of ['Runtime.consoleAPICalled', 'Runtime.exceptionThrown']) {
      this.cdp.on(method, (params, sessionId) => {
        for (const listener of this.listeners) if (listener.method === method && listener.sessionId === sessionId) listener.fn(listener.read(params))
      })
    }
    this.cdp.on('Page.javascriptDialogOpening', (dialog, sessionId) => {
      this.popup.popup = { message: () => dialog.message, type: () => dialog.type, defaultValue: () => dialog.defaultPrompt }
      const accept = (this.popup.actionType || this.popup.defaultAction) === 'accept'
      this.cdp.send('Page.handleJavaScriptDialog', { accept }, sessionId).catch(err => this.debugSection('Popup', err.message))
    })
    this.cdp.on('Page.frameNavigated', ({ frame }, sessionId) => {
      if (sessionId === this.sessionId && !frame.parentId) this._lastUrl = frame.url + (frame.urlFragment || '')
    })
    this.cdp.on('Page.navigatedWithinDocument', ({ frameId, url }, sessionId) => {
      if (sessionId === this.sessionId && frameId === this.targetId) this._lastUrl = url
    })
  }

  _logEntry({ type, args }) {
    const text = args.map(arg => (arg.value !== undefined ? String(arg.value) : arg.description || arg.type)).join(' ')
    return { type: () => type, text: () => text }
  }

  _onPageEvent(method, fn, read) {
    this.listeners.push({ method, fn, read, sessionId: this.sessionId })
  }

  _offPageEvent(fn) {
    this.listeners = this.listeners.filter(listener => listener.fn !== fn)
  }

  get page() {
    return pageOf(this)
  }

  async _before(test) {
    this.contextId = undefined
    this.pages.clear()
    this.contexts.clear()
    this.popup.clear()
    this.logs = []
    this.listeners = []
    await this._openPage()
    if (test?.opts?.cookies?.length) await this.cdp.send('Storage.setCookies', { cookies: test.opts.cookies })
  }

  _newTarget() {
    if (this._adopted) return { targetId: this._adopted }
    return this.cdp.send('Target.createTarget', { url: 'about:blank', browserContextId: this.contextId })
  }

  async _openPage(targetId = null, device = {}) {
    Object.assign(this, { frames: [], held: new Set(), withinCandidates: null, _adopted: targetId, _lastUrl: 'about:blank' })
    try {
      await super._before()
    } finally {
      this._adopted = null
    }
    const { emulate, userAgent, locale, colorScheme, windowSize, httpCache, ignoreHTTPSErrors, basicAuth, blockResources } = this.options
    const send = (method, params) => this.cdp.send(method, params, this.sessionId)
    if (httpCache === false) await send('Network.setCacheDisabled', { cacheDisabled: true })
    if (ignoreHTTPSErrors) await send('Security.setIgnoreCertificateErrors', { ignore: true })
    if (basicAuth) await send('Fetch.enable', { handleAuthRequests: true, patterns: (blockResources.length ? blockResources : ['']).map(type => ({ urlPattern: '*', resourceType: type ? type[0].toUpperCase() + type.slice(1) : undefined })) })
    const size = String(windowSize || '').match(/^(\d+)\s*[x,]\s*(\d+)$/)
    const options = { ...(size ? { viewport: { width: +size[1], height: +size[2] } } : {}), userAgent, locale, colorScheme, ...emulate, ...device }
    if (options.viewport) {
      const { viewport, deviceScaleFactor = 0, isMobile = false } = options
      await send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor, mobile: isMobile })
    }
    if (options.hasTouch) await send('Emulation.setTouchEmulationEnabled', { enabled: true })
    if (options.userAgent) await send('Emulation.setUserAgentOverride', { userAgent: options.userAgent, acceptLanguage: options.locale })
    if (options.locale) await send('Emulation.setLocaleOverride', { locale: options.locale })
    if (options.timezoneId) await send('Emulation.setTimezoneOverride', { timezoneId: options.timezoneId })
    if (options.colorScheme) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: options.colorScheme }] })
    if (options.extraHTTPHeaders) await send('Network.setExtraHTTPHeaders', { headers: options.extraHTTPHeaders })
  }

  async _remote(method, params) {
    const res = await this.cdp.send(method, { awaitPromise: true, ...params }, this.sessionId)
    if (res.exceptionDetails) {
      const { exception, text } = res.exceptionDetails
      throw new Error('Error in browser script: ' + (exception ? exception.description || exception.value : text))
    }
    return res.result || {}
  }

  async _evaluateIn(params) {
    const frame = this.frames.at(-1)
    if (!frame) return this._remote('Runtime.evaluate', params)
    const deadline = Date.now() + this.options.waitForTimeout * 1000
    for (;;) {
      const contextId = this.contexts.get(this.sessionId + ' ' + frame.frameId)
      try {
        if (contextId) return await this._remote('Runtime.evaluate', { ...params, contextId })
      } catch (err) {
        if (!GONE.test(err.message)) throw err
      }
      if (Date.now() > deadline) throw new Error('Frame is not in the page any more')
      await new Promise(resolve => setTimeout(resolve, this.options.pollInterval))
    }
  }

  async _evaluate(expression) {
    return (await this._evaluateIn({ expression, returnByValue: true })).value
  }

  _callArguments(objectId, fn, args) {
    return {
      objectId,
      functionDeclaration: `function (...args) { return (${fn.toString()})(this, ...args) }`,
      arguments: args.map(arg => (arg?.objectId ? { objectId: arg.objectId } : arg === undefined ? {} : { value: arg })),
    }
  }

  async _callOn(objectId, fn, args) {
    return (await this._remote('Runtime.callFunctionOn', { ...this._callArguments(objectId, fn, args), returnByValue: true })).value
  }

  async _listOn(objectId, fn, args, frames) {
    return this._listed(await this._remote('Runtime.callFunctionOn', this._callArguments(objectId, fn, args)), frames)
  }

  async _listed(list, frames = this.frames) {
    if (!list.objectId) return []
    const { result } = await this.cdp.send('Runtime.getProperties', { objectId: list.objectId, ownProperties: true }, this.sessionId)
    const handles = result.filter(p => /^\d+$/.test(p.name)).map(p => new CDPElementHandle(this, null, null, null, p.value.objectId))
    for (const handle of handles) handle.frames = frames
    return handles
  }

  async _handles(candidates, context = null) {
    const { found } = await this._runSelected(candidates, 'count', null, null, context)
    if (!found) return []
    const scope = [this.withinCandidates, context && this._candidates(context)].filter(Boolean)
    const args = [candidates, 'elements', null, scope.length ? scope : null, null].map(arg => JSON.stringify(arg)).join(', ')
    return this._listed(await this._evaluateIn({ expression: `window.__codecept.run(${args}).result` }))
  }

  async _locate(locator) {
    return this._handles(this._candidates(locator))
  }

  async _locateElement(locator) {
    return (await this._locate(locator))[0]
  }

  async _locateClickable(locator) {
    return this._handles(this._candidates(locator, 'clickable'))
  }

  async _locateFields(locator) {
    return this._handles(this._candidates(locator, 'field'))
  }

  async _locateCheckable(locator) {
    return this._handles(this._candidates(locator, 'checkable'))
  }

  async _runSelected(candidates, action, payload, selection, context = null) {
    const res = await super._runSelected(candidates, action, payload, selection, context)
    if (action !== 'rect' || !res?.result || !this.frames.length) return res
    const offset = await this._frameOffset(this.frames)
    return { ...res, result: { ...res.result, x: res.result.x + offset.x, y: res.result.y + offset.y } }
  }

  async _frameOffset(frames) {
    const sum = { x: 0, y: 0 }
    for (const { owner } of frames) {
      const [x, y] = await owner.evaluate(el => {
        const rect = el.getBoundingClientRect()
        return [rect.x + el.clientLeft, rect.y + el.clientTop]
      })
      sum.x += x
      sum.y += y
    }
    return sum
  }

  async _frameOf(owner) {
    const { node } = await this.cdp.send('DOM.describeNode', { objectId: await owner._remote() }, this.sessionId)
    const frameId = node.frameId || node.contentDocument?.frameId
    if (!frameId) throw new Error('Element is not a frame')
    return { frameId, owner }
  }

  async _inFrames(frames, fn) {
    const before = this.frames
    this.frames = frames
    try {
      return await fn()
    } finally {
      this.frames = before
    }
  }

  async switchTo(locator) {
    if (locator === undefined || locator === null) {
      this.frames = []
      return
    }
    const found = Number.isInteger(locator) ? (await this._locate({ css: 'iframe, frame' }))[locator] : (await this._locate(new Locator(locator, 'css')))[0]
    if (!found) throw new Error(`Frame ${JSON.stringify(locator)} was not found by text|CSS|XPath`)
    this.frames = [...this.frames, await this._frameOf(found)]
  }

  async _withinBegin(locator) {
    const context = new Locator(locator)
    if (!context.isFrame()) return super._withinBegin(locator)
    const path = context.value
    if (Array.isArray(path)) this.frames = []
    for (const frame of [].concat(path)) await this.switchTo(frame)
  }

  async _withinEnd() {
    this.frames = []
    return super._withinEnd()
  }

  _url(path) {
    return /^\w+:./.test(path) ? path : super._url(path)
  }

  async amOnPage(url) {
    this.frames = []
    const address = this._url(url)
    const { loaderId, errorText } = await this.cdp.send('Page.navigate', { url: address }, this.sessionId)
    if (errorText) throw new Error(`Cannot open ${address}: ${errorText}`)
    await this._waitForPageLoad(loaderId, `Page did not load in ${this.options.getPageTimeout}s`)
    await this._probeCapabilities()
  }

  async grabCurrentUrl() {
    return this._inFrames([], () => super.grabCurrentUrl())
  }

  async grabTitle() {
    return this._inFrames([], () => super.grabTitle())
  }

  async _tabs() {
    const { targetInfos } = await this.cdp.send('Target.getTargets')
    const own = targetInfos.find(target => target.targetId === this.targetId)
    return targetInfos.filter(target => target.type === 'page' && target.browserContextId === own?.browserContextId).map(target => target.targetId)
  }

  async _switchPage(targetId = null) {
    this.pages.set(this.targetId, this._keepPage())
    const known = this.pages.get(targetId)
    if (known) Object.assign(this, known)
    else await this._openPage(targetId)
  }

  async openNewTab() {
    await this._switchPage()
    return this._waitForAction()
  }

  async _switchTab(offset, what) {
    const tabs = await this._tabs()
    const targetId = tabs[tabs.indexOf(this.targetId) + offset]
    if (!targetId) throw new Error(`There is no ability to switch to ${what} tab with offset ${Math.abs(offset)}`)
    await this._switchPage(targetId)
    return this._waitForAction()
  }

  async switchToNextTab(num = 1) {
    return this._switchTab(num, 'next')
  }

  async switchToPreviousTab(num = 1) {
    return this._switchTab(-num, 'previous')
  }

  async _closeTab(targetId) {
    this.pages.delete(targetId)
    await this.cdp.send('Target.closeTarget', { targetId })
  }

  async closeCurrentTab() {
    const { targetId } = this
    await this.switchToPreviousTab()
    await this._closeTab(targetId)
  }

  async closeOtherTabs() {
    for (const targetId of await this._tabs()) if (targetId !== this.targetId) await this._closeTab(targetId)
  }

  async grabNumberOfOpenTabs() {
    return (await this._tabs()).length
  }

  async waitForNumberOfTabs(expected, sec) {
    const timeout = sec || this.options.waitForTimeout
    return this._poll(async () => (await this.grabNumberOfOpenTabs()) >= expected, timeout, `Expected ${expected} tabs are not met after ${timeout} sec.`)
  }

  amAcceptingPopups() {
    this.popup.actionType = 'accept'
  }

  amCancellingPopups() {
    this.popup.actionType = 'cancel'
  }

  acceptPopup() {
    this.popup.assertPopupActionType('accept')
  }

  cancelPopup() {
    this.popup.assertPopupActionType('cancel')
  }

  async seeInPopup(text) {
    this.popup.assertPopupVisible()
    stringIncludes('text in popup').assert(text, this.popup.popup.message())
  }

  async grabPopupText() {
    return this.popup.popup ? this.popup.popup.message() : null
  }

  async grabBrowserLogs() {
    const { logs } = this
    this.logs = []
    return logs
  }

  async refreshPage() {
    this.frames = []
    const message = 'Page did not reload in ' + this.options.getPageTimeout + 's'
    this._ensureLifecycleListener()
    let timer
    const begun = new Promise((resolve, reject) => {
      this._navStartWaiters.push({ resolve })
      timer = setTimeout(() => reject(new Error(message)), this.options.getPageTimeout * 1000)
    })
    begun.catch(() => {})
    try {
      await this.cdp.send('Page.reload', {}, this.sessionId)
      const loaderId = await begun
      const event = { networkidle: 'networkIdle', domcontentloaded: 'DOMContentLoaded' }[this.options.waitForNavigation] || 'load'
      if (this._lastMainFrameNav.loaderId === loaderId && this._lastMainFrameNav.events[event]) return
      await this._waitForPageLoad(loaderId, message)
    } finally {
      clearTimeout(timer)
    }
  }

  async _after() {
    if (this._main) Object.assign(this, this._main)
    this._main = null
    this.frames = []
    if (this.targetId) await this.closeOtherTabs().catch(err => this.debugSection('Tabs', err.message))
    return super._after()
  }

  async _cleanup() {}

  _keepPage() {
    const { contextId, sessionId, targetId, withinCandidates, held, frames, _lastMainFrameNav, _lastUrl } = this
    return { contextId, sessionId, targetId, withinCandidates, held, frames, _lastMainFrameNav, _lastUrl }
  }

  _session() {
    let outer
    let current
    return {
      start: async (name, config) => {
        const before = this._keepPage()
        this._main ||= before
        const { browserContextId } = await this.cdp.send('Target.createBrowserContext')
        this.contextId = browserContextId
        try {
          await this._openPage(null, config)
          return this._keepPage()
        } finally {
          Object.assign(this, before)
        }
      },
      stop: async page => {
        if (page) await this.cdp.send('Target.disposeBrowserContext', { browserContextId: page.contextId }).catch(err => this.debugSection('Session', err.message))
      },
      loadVars: async page => {
        outer = this._keepPage()
        current = page
        Object.assign(this, page)
      },
      restoreVars: async () => {
        if (!outer) return
        Object.assign(current, this._keepPage())
        Object.assign(this, outer)
      },
    }
  }

  _modifiers() {
    let mask = 0
    for (const name of this.held) mask |= MODIFIERS[name] || 0
    return mask
  }

  async _keyDown(name) {
    const { text, ...key } = describeKey(name)
    if (MODIFIERS[key.key]) this.held.add(key.key)
    const modifiers = this._modifiers()
    const typed = modifiers & ~MODIFIERS.Shift ? undefined : text
    await this.cdp.send('Input.dispatchKeyEvent', { type: typed ? 'keyDown' : 'rawKeyDown', ...key, modifiers, ...(typed ? { text: typed, unmodifiedText: typed } : {}) }, this.sessionId)
  }

  async _keyUp(name) {
    const { text, ...key } = describeKey(name)
    this.held.delete(key.key)
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key, modifiers: this._modifiers() }, this.sessionId)
  }

  async _press(key) {
    const keys = Array.isArray(key) ? key : key.length > 1 ? key.split('+') : [key]
    for (const name of keys) await this._keyDown(name)
    for (const name of [...keys].reverse()) await this._keyUp(name)
  }

  async pressKey(key) {
    const armed = this._armActionSettle()
    await this._press(Array.isArray(key) ? key : [key])
    return this._waitForAction(armed)
  }

  async pressKeyDown(key) {
    await this._keyDown(key)
  }

  async pressKeyUp(key) {
    await this._keyUp(key)
  }

  async type(keys, delay = null) {
    if (!Array.isArray(keys)) keys = [...String(keys)]
    for (const key of keys) {
      const name = key === '\n' ? 'Enter' : key === '\t' ? 'Tab' : key
      await this._keyDown(name)
      await this._keyUp(name)
      if (delay) await new Promise(resolve => setTimeout(resolve, delay))
    }
  }

  async _pointOf(locator, context, kind = 'element') {
    const candidates = this._candidates(locator, kind)
    await this._recordElement(candidates, context)
    const res = await this._run(candidates, 'rect', null, context)
    if (!res.found) throw new ElementNotFound(locator)
    const { x, y, width, height } = res.result
    return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) }
  }

  async _mouse(type, x, y, rest = {}) {
    await this.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'none', buttons: 0, modifiers: this._modifiers(), ...rest }, this.sessionId)
  }

  async moveCursorTo(locator, offsetX = 0, offsetY = 0) {
    let context = null
    if (typeof offsetX !== 'number') {
      context = offsetX
      offsetX = 0
    }
    const { x, y } = await this._pointOf(locator, context)
    await this._mouse('mouseMoved', x + offsetX, y + offsetY)
  }

  async _clickAt(x, y, button = 'left', count = 1) {
    const buttons = { left: 1, right: 2, middle: 4 }[button]
    await this._mouse('mouseMoved', x, y)
    for (let clickCount = 1; clickCount <= count; clickCount++) {
      await this._mouse('mousePressed', x, y, { button, buttons, clickCount })
      await this._mouse('mouseReleased', x, y, { button, clickCount })
    }
  }

  async doubleClick(locator, context = null) {
    const { x, y } = await this._pointOf(locator, context, 'clickable')
    const armed = this._armActionSettle()
    await this._clickAt(x, y, 'left', 2)
    return this._waitForAction(armed)
  }

  async _shot(path) {
    const { data } = await this.cdp.send('Page.captureScreenshot', { format: 'png' }, this.sessionId)
    const image = Buffer.from(data, 'base64')
    if (path) fs.writeFileSync(path, image)
    return image
  }

  async dragAndDrop(source, target) {
    const from = await this._pointOf(source, null)
    await this._mouse('mouseMoved', from.x, from.y)
    await this._mouse('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1 })
    const to = await this._pointOf(target, null)
    for (let step = 1; step <= 5; step++) {
      await this._mouse('mouseMoved', Math.round(from.x + ((to.x - from.x) * step) / 5), Math.round(from.y + ((to.y - from.y) * step) / 5), { button: 'left', buttons: 1 })
    }
    await this._mouse('mouseReleased', to.x, to.y, { button: 'left', clickCount: 1 })
    return this._waitForAction()
  }

  async seeNumberOfElements(locator, num) {
    const found = await this.grabNumberOfElements(locator)
    return equals('expected number of elements (' + new Locator(locator) + ') is ' + num + ', but found ' + found).assert(found, num)
  }

  async seeTitleEquals(text) {
    return equals('web page title').assert(await this.grabTitle(), text)
  }

  async seeTextEquals(text, context = null) {
    return equals('text').assert(context ? await this.grabTextFrom(context) : await this.executeScript(() => document.body.innerText), text)
  }

  async _onElement(locator, fn, args = []) {
    const found = await this._evaluateOnElement(this._candidates(locator), null, null, fn, args)
    if (found === null) throw new ElementNotFound(locator)
    return found
  }

  async grabCheckedElementStatus(locator) {
    return this._onElement(locator, el => !!el.checked)
  }

  async grabDisabledElementStatus(locator) {
    return this._onElement(locator, el => !!el.disabled)
  }

  async grabElementBoundingRect(locator, property) {
    const rect = await this._onElement(locator, el => {
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    })
    return property ? rect[property] : rect
  }

  async _waitOn(locator, sec, fn, args, message) {
    const timeout = sec || this.options.waitForTimeout
    const candidates = this._candidates(locator)
    return this._poll(() => this._evaluateOnElement(candidates, null, null, fn, args).catch(() => false), timeout, 'element (' + new Locator(locator) + ') ' + message + ' after ' + timeout + ' sec')
  }

  async waitForEnabled(locator, sec) {
    return this._waitOn(locator, sec, el => !el.disabled, [], 'still not enabled')
  }

  async waitForDisabled(locator, sec) {
    return this._waitOn(locator, sec, el => !!el.disabled, [], 'is still enabled')
  }

  async waitForClickable(locator, sec) {
    await this.waitForVisible(locator, sec)
    return this.waitForEnabled(locator, sec)
  }

  async waitForValue(field, value, sec) {
    return this._waitOn(field, sec, (el, expected) => (el.value || '').includes(expected), [value], 'is not in DOM or has no value "' + value + '"')
  }

  async waitNumberOfVisibleElements(locator, num, sec) {
    const timeout = sec || this.options.waitForTimeout
    return this._poll(async () => (await this.grabNumberOfVisibleElements(locator)) === num, timeout, 'The number of elements (' + new Locator(locator) + ') is not ' + num + ' after ' + timeout + ' sec')
  }
}

export default BloodBrowser
