import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { zipSync } from 'fflate'
import { importGame } from '../scripts/import.mjs'
import { catalog } from '../scripts/catalog.mjs'

function root(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'coolplay-zip-'))
  const games = path.join(home, 'games')
  fs.mkdirSync(games)
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }))
  return games
}
const manifest = {
  title: '练习曲',
  tags: ['3D'],
  cover: 'cover.webp',
  description: '测试',
  screenshots: ['截图/一.png'],
  bundle: true,
}
function zip(prefix = '', extra = {}, g = manifest) {
  const input = {
    'game.json': JSON.stringify(g),
    'cover.webp': 'cover',
    '截图/一.png': '1',
    'play/index.html': '<script src="main.js"></script>',
    'play/main.js': 'window.ready=true',
    'notes.txt': 'private',
    ...extra,
  }
  return Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(input).map(([name, value]) => [prefix + name, Buffer.from(value)]),
      ),
    ),
  )
}
test('导入 3 种目录布局并跳过未引用文件', async (t) => {
  const dir = root(t)
  for (const [id, prefix] of [
    ['game1', ''],
    ['game2', 'game2/'],
    ['game3', 'games/game3/'],
  ]) {
    const result = await importGame(zip(prefix), { filename: 'game1.zip' }, dir)
    assert.deepEqual(result, { id, replaced: false, count: 5, skipped: 1 })
    assert.ok(!fs.existsSync(path.join(dir, id, 'notes.txt')))
    assert.ok(fs.existsSync(path.join(dir, id, 'play/main.js')))
  }
  assert.equal(catalog(dir).length, 3)
})
test('Arena 项目只导入 coolplay 中的网页和素材，保留源码包在站点之外', async (t) => {
  const dir = root(t)
  const data = Buffer.from(
    zipSync({
      'project/.gitignore': Buffer.from('dist'),
      'project/package.json': Buffer.from('{}'),
      'project/src/App.tsx': Buffer.from('export default function App() {}'),
      'project/src/game.json': Buffer.from('{}'),
      'project/index.html': Buffer.from('<script src="/src/main.tsx"></script>'),
      'project/coolplay/sky-hop/game.json': Buffer.from(
        JSON.stringify({ ...manifest, screenshots: [] }),
      ),
      'project/coolplay/sky-hop/cover.webp': Buffer.from('cover'),
      'project/coolplay/sky-hop/play/index.html': Buffer.from('<script src="./assets/app.js"></script>'),
      'project/coolplay/sky-hop/play/assets/app.js': Buffer.from('window.ready=true'),
    }),
  )
  const result = await importGame(data, { filename: 'arena.zip' }, dir)
  assert.equal(result.id, 'sky-hop')
  assert.deepEqual(fs.readdirSync(path.join(dir, 'sky-hop')).sort(), ['cover.webp', 'game.json', 'play'])
  assert.ok(fs.existsSync(path.join(dir, 'sky-hop/play/assets/app.js')))
  assert.equal(catalog(dir)[0].entry, 'play/index.html')
  await assert.rejects(importGame(zip('coolplay/sky-hop/', { 'play/.env': 'bad' }), {}, dir))
})
test('ID 冲突时等待确认，替换失败不影响原版，成功有备份', async (t) => {
  const dir = root(t)
  const data = zip('test/')
  await importGame(data, {}, dir)
  const edit = zip('test/', {}, { ...manifest, title: '新版' })
  assert.equal((await importGame(edit, {}, dir)).ask, true)
  await assert.rejects(
    importGame(zip('test/', {}, { ...manifest, cover: 'missing.png' }), { replace: 'test' }, dir),
  )
  assert.equal(catalog(dir)[0].title, manifest.title)
  await importGame(edit, { replace: 'test' }, dir)
  assert.equal(catalog(dir)[0].title, '新版')
  const backups = path.join(dir, '..', '.coolplay-backups')
  assert.equal(catalog(backups)[0].title, manifest.title)
})
test('拒绝越界路径、损坏包、重复文件、多游戏与错误元数据', async (t) => {
  const dir = root(t)
  for (const data of [
    zip('test/', { '../outside': 'abc' }),
    zip('test/', { 'play/.env': 'foo' }),
    zip('test/', { 'COVER.webp': 'bad' }),
    zip('', { 'other/game.json': '{}' }),
    Buffer.from('bad'),
    zip('test/', {}, { ...manifest, tags: [] }),
    zip('test/', {}, { ...manifest, screenshots: 'foo' }),
  ]) {
    await assert.rejects(importGame(data, { id: 'sample' }, dir))
  }
  assert.deepEqual(fs.readdirSync(dir), [])
})
