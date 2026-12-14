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
    for (const g of games.slice(0, 5)) {
      await page.goto(root + '#/game/' + g.id)
      await page.waitForFunction((title) => document.querySelector('h1')?.textContent === title, g.title)
      assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
      assert.equal(await page.locator('.resources a').count(), g.project ? 1 : 0)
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
