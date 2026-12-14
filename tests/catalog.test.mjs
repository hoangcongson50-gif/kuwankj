import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { unzipSync } from 'fflate'
import { catalog, safeFile, validId, bundle } from '../scripts/catalog.mjs'
import { save } from '../scripts/save.mjs'

function form() {
  const data = new FormData()
  for (const [k, v] of Object.entries({
    id: 'demo',
    title: '测试',
    date: '2026-10-01',
    tags: '3D、动作',
    description: '说明',
    mode: 'url',
    url: 'https://example.org/',
  }))
    data.set(k, v)
  data.set('cover', new File(['abc'], 'test.png'))
  data.get('cover').content = Buffer.from('abc')
  return data
}
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'coolplay-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
test('只允许目录内的资源', () => {
  for (const p of ['../x', 'C:/x', '/x', 'ok/../x', 'node/.env', 'con', 'a\\b'])
    assert.throws(() => safeFile(p))
  assert.equal(validId('../demo'), false)
  assert.equal(safeFile('data/贴图.png'), 'data/贴图.png')
})
test('保存、拒绝重复 ID 和非法网址、下架', (t) => {
  const dir = fixture(t),
    data = form()
  save(data, dir)
  assert.throws(() => save(data, dir))
  data.set('editing', 'demo')
  data.delete('cover')
  data.set('url', 'javascript:alert(1)')
  assert.throws(() => save(data, dir))
  assert.equal(catalog(dir)[0].url, 'https://example.org/')
  data.set('url', 'https://example.net/')
  data.set('hidden', 'on')
  save(data, dir)
  assert.equal(catalog(dir).length, 0)
  assert.deepEqual(catalog(dir, true)[0].tags, ['3D', '动作'])
})
test('目录上传和可下载的 ZIP', (t) => {
  const dir = fixture(t),
    data = form()
  data.set('mode', 'local')
  data.set('bundle', 'on')
  data.set('paths', JSON.stringify(['index.html', 'media/main.js']))
  for (const name of ['index.html', 'main.js']) data.append('pages', new File([name], name))
  for (const f of data.getAll('pages')) f.content = Buffer.from(f.name)
  save(data, dir)
  assert.equal(catalog(dir)[0].project, 'source.zip')
  assert.equal(catalog(dir, true)[0].playCount, 2)
  assert.equal(catalog(dir)[0].playCount, undefined)
  const zip = unzipSync(bundle(path.join(dir, 'demo', 'play')))
  assert.equal(Buffer.from(zip['media/main.js']).toString(), 'main.js')
})
