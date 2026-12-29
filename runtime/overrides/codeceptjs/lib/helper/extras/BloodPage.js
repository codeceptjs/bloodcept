const only = (name, own) =>
  new Proxy(own, {
    get(target, key) {
      if (key in target || typeof key === 'symbol' || key === 'then') return target[key]
      throw new Error(`${name}.${key} is not available in bloodcept: the browser inside it has no Playwright, only the most used methods of its page`)
    },
  })

/**
 * The part of Playwright's `page` that helpers use most, on top of the browser inside.
 */
export default function pageOf(helper) {
  const first = async selector => {
    const [el] = await helper._locate(selector)
    if (!el) throw new Error('Element ' + JSON.stringify(selector) + ' was not found by text|CSS|XPath')
    return el
  }
  const page = {
    goto: url => helper.amOnPage(url),
    reload: () => helper.refreshPage(),
    url: () => helper._lastUrl,
    title: () => helper.grabTitle(),
    content: () => helper.grabSource(),
    evaluate: (fn, ...args) => helper.executeScript(fn, ...args),
    waitForTimeout: ms => new Promise(resolve => setTimeout(resolve, ms)),
    waitForFunction: (fn, args, { timeout } = {}) => helper.waitForFunction(fn, args === undefined ? [] : [args], timeout && timeout / 1000),
    waitForSelector: async (selector, { timeout, state = 'visible' } = {}) => {
      const sec = timeout && timeout / 1000
      if (state === 'hidden') return helper.waitForInvisible(selector, sec)
      if (state === 'detached') return helper.waitForDetached(selector, sec)
      await (state === 'attached' ? helper.waitForElement(selector, sec) : helper.waitForVisible(selector, sec))
      return first(selector)
    },
    $: async selector => (await helper._locate(selector))[0] || null,
    $$: selector => helper._locate(selector),
    screenshot: async ({ path } = {}) => helper._shot(path),
    setViewportSize: ({ width, height }) => helper.resizeWindow(width, height),
    bringToFront: async () => {},
    isClosed: () => !helper.sessionId,
    screencast: undefined,
    on: (event, fn) => {
      if (event === 'console') return helper._onPageEvent('Runtime.consoleAPICalled', fn, params => helper._logEntry(params))
      if (event === 'pageerror') return helper._onPageEvent('Runtime.exceptionThrown', fn, ({ exceptionDetails: { exception, text } }) => new Error(exception?.description || text))
      throw new Error(`page.on('${event}') is not available in bloodcept, only 'console' and 'pageerror'`)
    },
    off: (event, fn) => helper._offPageEvent(fn),
    keyboard: only('page.keyboard', {
      down: key => helper._keyDown(key),
      up: key => helper._keyUp(key),
      press: key => helper._press(key),
      type: (text, { delay } = {}) => helper.type(text, delay),
    }),
    mouse: only('page.mouse', {
      move: (x, y) => helper._mouse('mouseMoved', x, y),
      click: (x, y, { button = 'left', clickCount = 1 } = {}) => helper._clickAt(x, y, button, clickCount),
      dblclick: (x, y) => helper._clickAt(x, y, 'left', 2),
    }),
  }
  for (const name of ['click', 'dblclick', 'hover', 'focus', 'check', 'uncheck', 'fill', 'type', 'press', 'textContent', 'innerText', 'innerHTML', 'inputValue', 'getAttribute', 'isVisible', 'isEnabled', 'isDisabled', 'isChecked']) {
    page[name] = async (selector, ...args) => (await first(selector))[name](...args)
  }
  return only('page', page)
}
