import assert from 'node:assert'
import { within, session, pause } from 'codeceptjs'
import { tryTo } from 'codeceptjs/effects'

Feature('Browser')

Scenario('page object and custom helper', async ({ I, form }) => {
  I.amOnPage('/')
  await form.add('Ann')
  await form.add('Bob')
  assert.deepEqual(await I.grabTextFromAll('#list li'), ['Ann', 'Bob'])
  assert.equal(await I.seeHeading('Hello'), 'page object and custom helper')
  I.waitForText('Arrived', 2)
  I.selectOption('#color', 'Green')
  I.seeInField('#color', 'g')
})

Scenario('keys', ({ I }) => {
  I.amOnPage('/')
  I.click('#name')
  I.type('Hey you')
  I.pressKey('Backspace')
  I.seeInField('#name', 'Hey yo')
})

Scenario('frames, popups and tabs', async ({ I }) => {
  I.amOnPage('/frames.html')
  await within({ frame: '#one' }, () => {
    I.fillField('who', 'Bob')
    I.click('Go')
    I.see('Hi Bob')
  })
  I.amCancellingPopups()
  I.click('Ask')
  I.seeInPopup('Sure?')
  I.click('Open')
  I.waitForNumberOfTabs(2, 2)
  I.switchToNextTab()
  I.seeInCurrentUrl('inner.html')
  I.closeCurrentTab()
  I.see('Outer')
})

Scenario('two sessions', ({ I }) => {
  I.amOnPage('/')
  I.fillField('#name', 'first')
  session('other', () => {
    I.amOnPage('/')
    I.dontSeeInField('#name', 'first')
  })
  I.seeInField('#name', 'first')
})

Scenario('screenshot', ({ I }) => {
  I.amOnPage('/')
  I.saveScreenshot('page.png')
  I.amInPath('output')
  I.seeFile('page.png')
})

Scenario('a page that cannot be opened', async ({ I }) => {
  assert.equal(await tryTo(() => I.amOnPage('http://127.0.0.1:65533/')), false)
  I.amOnPage('/')
  I.see('Hello', 'h1')
})

Scenario('pause goes on without a terminal', ({ I }) => {
  I.amOnPage('/')
  pause()
  I.see('Hello', 'h1')
})

for (const visit of [1, 2]) {
  Scenario('scripts are shared with other tests, answers for a user are not: visit ' + visit, ({ I }) => {
    I.amOnPage('/cached.html')
    I.see('Script ran', 'h1')
    I.waitForText('visit=' + visit, 5, 'output')
  })
}

Scenario('this one fails @fails', ({ I }) => {
  I.amOnPage('/')
  I.see('Goodbye', 'h1')
})
