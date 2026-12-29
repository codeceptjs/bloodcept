import fs from 'fs'
import Locator from '../../locator.js'

const toLocator = selector => {
  if (typeof selector !== 'string') return new Locator(selector)
  if (selector.startsWith('xpath=')) return new Locator({ xpath: selector.slice(6) })
  return new Locator(selector.replace(/^css=/, ''), 'css')
}

/**
 * An element of the page with the methods Playwright's own handles have, for `WebElement`, `els` functions and
 * helpers that take elements from `_locate`. It is a remote object when it has an `objectId`; otherwise it is found
 * again by its locator each time.
 */
class CDPElementHandle {
  constructor(helper, candidates, index, context = null, objectId = null) {
    this.helper = helper
    this.candidates = candidates
    this.index = index
    this.context = context
    this.objectId = objectId
    this.frames = helper.frames
  }

  async evaluate(fn, ...args) {
    if (this.objectId) return this.helper._callOn(this.objectId, fn, args)
    return this.helper._evaluateOnElement(this.candidates, this.index == null ? null : { index: this.index }, this.context, fn, args)
  }

  async _remote() {
    if (!this.objectId) {
      const found = await this.helper._handles(this.candidates, this.context)
      const handle = found.at(this.index > 0 ? this.index - 1 : this.index || 0)
      if (!handle) throw new Error('Element is not in the page any more')
      this.objectId = handle.objectId
    }
    return this.objectId
  }

  outerHTML() {
    return this.evaluate(el => el.outerHTML)
  }

  innerHTML() {
    return this.evaluate(el => el.innerHTML)
  }

  innerText() {
    return this.evaluate(el => el.innerText)
  }

  textContent() {
    return this.evaluate(el => el.textContent)
  }

  inputValue() {
    return this.evaluate(el => el.value)
  }

  getAttribute(name) {
    return this.evaluate((el, attr) => el.getAttribute(attr), name)
  }

  isVisible() {
    return this.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility === 'visible'
    })
  }

  async isHidden() {
    return !(await this.isVisible())
  }

  isEnabled() {
    return this.evaluate(el => !el.disabled)
  }

  isDisabled() {
    return this.evaluate(el => !!el.disabled)
  }

  isChecked() {
    return this.evaluate(el => !!el.checked)
  }

  scrollIntoViewIfNeeded() {
    return this.evaluate(el => {
      el.scrollIntoView({ block: 'center', inline: 'center' })
    })
  }

  async boundingBox() {
    const rect = await this.evaluate(el => {
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    })
    if (!rect || (!rect.width && !rect.height)) return null
    const offset = await this.helper._frameOffset(this.frames)
    return { ...rect, x: rect.x + offset.x, y: rect.y + offset.y }
  }

  async _point(position) {
    await this.scrollIntoViewIfNeeded()
    const box = await this.boundingBox()
    if (!box) throw new Error('Element is not visible')
    return position ? { x: box.x + position.x, y: box.y + position.y } : { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }

  async click({ position, button = 'left', clickCount = 1 } = {}) {
    const { x, y } = await this._point(position)
    await this.helper._clickAt(x, y, button, clickCount)
  }

  dblclick(options) {
    return this.click({ ...options, clickCount: 2 })
  }

  async hover({ position } = {}) {
    const { x, y } = await this._point(position)
    await this.helper._mouse('mouseMoved', x, y)
  }

  focus() {
    return this.evaluate(el => {
      el.focus()
    })
  }

  async fill(text) {
    const done = await this.evaluate((el, value) => {
      el.focus()
      if (el.tagName === 'INPUT' && /^(date|time|datetime-local|month|week|color|range)$/.test(el.type)) {
        el.value = value
        for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }))
        return true
      }
      if (el.select) el.select()
      else getSelection().selectAllChildren(el)
      return false
    }, String(text))
    if (done) return
    if (text === '') await this.helper._press('Backspace')
    else await this.helper.cdp.send('Input.insertText', { text: String(text) }, this.helper.sessionId)
  }

  async type(text, { delay } = {}) {
    await this.focus()
    await this.helper.type(text, delay)
  }

  async press(key) {
    await this.focus()
    await this.helper._press(key)
  }

  async check() {
    if (!(await this.isChecked())) await this.click()
  }

  async uncheck() {
    if (await this.isChecked()) await this.click()
  }

  async screenshot({ path } = {}) {
    await this.scrollIntoViewIfNeeded()
    const box = await this.boundingBox()
    if (!box) throw new Error('Element is not visible')
    const { data } = await this.helper.cdp.send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 } }, this.helper.sessionId)
    const image = Buffer.from(data, 'base64')
    if (path) fs.writeFileSync(path, image)
    return image
  }

  async $$(selector) {
    const locator = toLocator(selector)
    const find = (el, xpath, value) => {
      if (!xpath) return [...el.querySelectorAll(value)]
      const found = document.evaluate(value.replace(/^(\(*)\/\//, '$1.//'), el, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null)
      return Array.from({ length: found.snapshotLength }, (_, i) => found.snapshotItem(i))
    }
    return this.helper._listOn(await this._remote(), find, [locator.isXPath(), locator.simplify() || locator.value], this.frames)
  }

  async $(selector) {
    return (await this.$$(selector))[0] || null
  }

  async contentFrame() {
    const frames = [...this.frames, await this.helper._frameOf(this)]
    return { $: async selector => (await this.helper._inFrames(frames, () => this.helper._locate(toLocator(selector))))[0] || null }
  }

  absoluteXPath() {
    return this.evaluate(el => {
      const parts = []
      for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
        let index = 1
        for (let other = node.previousElementSibling; other; other = other.previousElementSibling) if (other.tagName === node.tagName) index++
        parts.unshift(node.tagName.toLowerCase() + (index > 1 ? '[' + index + ']' : ''))
      }
      return '//' + parts.join('/')
    })
  }
}

export default CDPElementHandle
