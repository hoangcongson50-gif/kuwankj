import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { homepage, saveHomepage, publicCatalog } from '../scripts/homepage.mjs'
import { save } from '../scripts/save.mjs'

test('首页名单独立保存、去重、拒绝过期修改，最新排序不受调整与旧版重号影响', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'coolplay-home-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const write = (id, date, hidden = false) => {
    const dir = path.join(root, 'games', id)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'cover.png'), 'image')
    fs.writeFileSync(
      path.join(dir, 'game.json'),
      JSON.stringify({
        title: id,
        date,
        hidden,
        description: 'game',
        tags: ['2D'],
        featured: 3,
        url: 'https://example.org/',
        cover: 'cover.png',
      }),
    )
  }
  write('b', '2026-11-14')
  write('a', '2026-11-14')
  write('c', '2026-11-13')
  const previous = { carousel: ['b'], recommended: ['b', 'a'] }
  fs.writeFileSync(path.join(root, 'homepage.json'), JSON.stringify(previous))
  const settings = { carousel: ['c', 'b'], recommended: ['a', 'b'] }
  saveHomepage({ previous, settings }, root)
  assert.deepEqual(homepage(root), settings)
  assert.deepEqual(
    publicCatalog(root).map((g) => [g.id, g.featured, g.recommended]),
    [
      ['a', 0, 1],
      ['b', 2, 2],
      ['c', 1, 0],
    ],
  )
  assert.throws(() => saveHomepage({ previous, settings }, root), /其他窗口/)
  const form = new FormData()
  for (const [key, value] of Object.entries({
    id: 'a',
    editing: 'a',
    title: '修改名称',
    tags: '2D',
    date: '2026-11-14',
    description: 'game',
    mode: 'url',
    url: 'https://example.org/',
  }))
    form.set(key, value)
  const games = path.join(root, 'games')
  assert.throws(() => save(form, games, () => saveHomepage({ previous, settings }, root)), /其他窗口/)
  assert.equal(publicCatalog(root).find((g) => g.id === 'a').title, 'a')
  assert.deepEqual(homepage(root), settings)
  for (const ids of [['a', 'a'], ['foo'], ['../etc']]) {
    assert.throws(() =>
      saveHomepage({ previous: settings, settings: { carousel: ids, recommended: [] } }, root),
    )
  }
  write('b', '2026-11-14', true)
  assert.deepEqual(
    publicCatalog(root).map((g) => g.id),
    ['a', 'c'],
  )
  write('b', '2026-11-14')
  assert.equal(publicCatalog(root)[1].featured, 2)
  saveHomepage({ previous: settings, settings: { carousel: [], recommended: [] } }, root)
  assert.ok(publicCatalog(root).every((g) => !g.featured && !g.recommended))
})
