// Exercise the built site under a repository prefix without a running local editor.
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const games = JSON.parse(fs.readFileSync('dist/catalog.json', 'utf8'))
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  const root = 'https://preview.invalid/coolplay/'
  await page.route('**/*', async (route) => {
    const url = route.request().url()
    if (!url.startsWith(root)) return route.abort()
    const key = decodeURIComponent(new URL(url).pathname.slice('/coolplay/'.length)) || 'index.html'
    if (key.includes('..') || !fs.existsSync('dist/' + key)) {
      errors.push(key)
      return route.abort()
    }
    return route.fulfill({ path: 'dist/' + key, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 960 })
    await page.goto(root)
    await page.waitForSelector('.library')
    assert.equal(await page.locator('.admin-link').count(), 0)
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
    const ids = (selector) =>
      page
        .locator(selector + ' .card')
        .evaluateAll((cards) => cards.map((card) => card.hash.split('/').pop()))
    const picks = games
      .filter((g) => g.recommended)
      .sort((a, b) => a.recommended - b.recommended)
      .map((g) => g.id)
    assert.equal(await page.textContent('nav .active'), '首页')
    assert.deepEqual(await ids('.picks'), picks)
    assert.deepEqual(
      await ids('.recent'),
      games.slice(0, 6).map((g) => g.id),
    )
    if (await page.locator('.autoplay').count()) {
      const selected = page.locator('.dots [aria-pressed="true"]')
      const first = await selected.getAttribute('aria-label')
      await page.click('.hero .right')
      assert.notEqual(await selected.getAttribute('aria-label'), first)
      await page.click('.hero .left')
      assert.equal(await selected.getAttribute('aria-label'), first)
    }
    await page.getByRole('link', { name: '推荐', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('nav .active')?.textContent === '推荐')
    assert.equal(await page.locator('.hero').count(), 0)
    assert.deepEqual(await ids('.library'), picks)
    await page.getByRole('link', { name: '最新', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('nav .active')?.textContent === '最新')
    assert.deepEqual(
      await ids('.library'),
      games.map((g) => g.id),
    )
    for (const g of games.slice(0, 6)) {
      await page.goto(root + '#/game/' + g.id)
      await page.waitForFunction((title) => document.querySelector('h1')?.textContent === title, g.title)
      assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
      assert.equal(await page.locator('.resources a').count(), g.project ? 1 : 0)
      for (const selector of ['#description', '#prompt']) {
        const excerpt = page.locator(selector)
        if (!(await excerpt.count())) continue
        const overflow = await excerpt
          .locator('p')
          .evaluate((p) => p.scrollHeight > 3 * parseFloat(getComputedStyle(p).lineHeight) + 1)
        const button = page.locator(selector + ' + .more')
        if (overflow) {
          await button.click()
          assert.equal(await button.getAttribute('aria-expanded'), 'true')
          await page.waitForFunction((s) => {
            const el = document.querySelector(s)
            return el.clientHeight >= el.scrollHeight
          }, selector)
          await button.click()
          assert.equal(await button.getAttribute('aria-expanded'), 'false')
        } else {
          assert.equal(await button.isVisible(), false)
        }
      }
      if (g.screenshots?.length > 3) {
        await page.click('.gallery .left')
        assert.equal(await page.locator('.thumbs button').last().getAttribute('aria-pressed'), 'true')
        await page.click('.screen')
        await page.keyboard.press('ArrowRight')
        assert.equal(await page.locator('.thumbs button').first().getAttribute('aria-pressed'), 'true')
        await page.keyboard.press('Escape')
        assert.equal(await page.locator('dialog[open]').count(), 0)
      }
      if (g.project) assert.ok(fs.existsSync('dist/games/' + g.id + '/' + g.project))
      if (g.entry) {
        await page.click('.primary')
        await page.frameLocator('iframe').locator('body').waitFor({ state: 'attached' })
      }
    }
  }
  assert.deepEqual(errors, [])
  console.log('子目录预览测试通过')
} finally {
  await browser.close()
}
