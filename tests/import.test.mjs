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

function arena(extra = {}, prefix = 'arena/') {
  const source = {
    'index.html':
      '<title>云上跳跃</title><div id="root"></div><script type="module" src="/src/main.tsx"></script>',
    'package.json': JSON.stringify({ scripts: { preinstall: 'exit 1', build: 'exit 1' } }),
    'vite.config.ts': 'throw new Error("must not execute")',
    'src/main.tsx':
      'import {createRoot} from "react-dom/client";import {App} from "@/App";import "./index.css";createRoot(document.getElementById("root")!).render(<App />)',
    'src/App.tsx':
      'import image from "./art.png";export function App(){return <img className="flex" src={image}/>}',
    'src/index.css': '@import "tailwindcss";',
    'src/art.png': 'test image',
    'public/extra.dat': 'public',
    'coolplay/game.json': JSON.stringify({ ...manifest, id: 'sky-hop' }),
    'coolplay/cover.webp': 'test cover',
    'coolplay/截图/一.png': 'test screenshot',
    ...extra,
  }
  return Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(source)
          .filter(([, data]) => data !== null)
          .map(([name, data]) => [prefix + name, Buffer.from(data)]),
      ),
    ),
  )
}
test('上架文案中的未转义引号可恢复，保留换行、原文和已转义引号', async (t) => {
  const dir = root(t)
  const description = '第一行\n村长说"不要回头"，继续前进。'
  const prompt = '保留"原文"'
  const json = JSON.stringify({ ...manifest, id: 'sky-hop', description, prompt }, null, 2)
  const malformed = json.replace('\\"不要回头\\"', '"不要回头"')
  const data = arena({ 'coolplay/game.json': malformed })
  const result = await importGame(data, {}, dir)
  assert.equal(result.repairedQuotes, true)
  const [g] = catalog(dir)
  assert.equal(g.description, description)
  assert.equal(g.prompt, prompt)
  assert.equal(g.project, undefined)
  const valid = await importGame(zip('valid/', { 'game.json': json }), { id: 'valid' }, dir)
  assert.equal(valid.repairedQuotes, undefined)
})
test('拒绝损坏编码、路径中的引号和歧义 JSON，不写入游戏', async (t) => {
  const dir = root(t)
  const from = (value) => importGame(zip('invalid/', { 'game.json': value }), {}, dir)
  await assert.rejects(from(Buffer.from([0xff, 0x80])), /编码错误/)
  const raw = JSON.stringify(manifest, null, 2)
  await assert.rejects(from(raw.replace('cover.webp', 'a"b".webp')), /格式错误/)
  await assert.rejects(from(raw.replace('测试', 'a"b"c"d"')), /格式错误/)
  await assert.rejects(from(raw.replace('测试', 'a"b')), /格式错误/)
  assert.deepEqual(fs.readdirSync(dir), [])
})
test('源码编译忽略上传的构建脚本，处理 React、TSX、Tailwind、别名及静态资源', async (t) => {
  const dir = root(t)
  const data = arena()
  const result = await importGame(data, { filename: 'raw.zip', shareSource: true }, dir)
  assert.equal(result.compiled, true)
  assert.equal(result.id, 'sky-hop')
  const game = path.join(dir, result.id)
  assert.ok(fs.readFileSync(path.join(game, 'project.zip')).equals(data))
  const read = (name) => fs.readFileSync(path.join(game, 'play', name), 'utf8')
  assert.match(read('index.html'), /src="\.\/app0\.js"/)
  assert.doesNotMatch(read('index.html'), /main\.tsx/)
  assert.match(read('app0.css'), /\.flex\s*\{/)
  assert.match(read('app0.js'), /assets\/art-/)
  assert.equal(read('extra.dat'), 'public')
  assert.equal(catalog(dir)[0].project, 'project.zip')
  assert.ok(!fs.existsSync(path.join(game, 'play/src')))
  const broken = arena({ 'src/main.tsx': 'import "unlisted-package"' })
  await assert.rejects(importGame(broken, { replace: 'sky-hop' }, dir), /unlisted-package/)
  assert.ok(fs.readFileSync(path.join(game, 'project.zip')).equals(data))
})
test('缺少上架资料可导入临时信息，默认不上传原包', async (t) => {
  const dir = root(t)
  const result = await importGame(
    arena({ 'coolplay/game.json': null }, ''),
    { filename: 'abc.zip' },
    dir,
  )
  assert.equal(result.fallback, true)
  assert.equal(catalog(dir)[0].title, '云上跳跃')
  assert.equal(catalog(dir)[0].id, 'abc')
  assert.ok(!fs.existsSync(path.join(dir, 'abc/project.zip')))
})
test('拒绝危险源码路径、敏感原包、未知依赖及编译错误，不写入半成品', async (t) => {
  const dir = root(t)
  await assert.rejects(importGame(arena({ '.env': 'secret' }), { shareSource: true }, dir), /不宜公开/)
  await assert.rejects(
    importGame(arena({ '.shots/': '', '.shots/.env': 'secret' }), { shareSource: true }, dir),
    /不宜公开/,
  )
  await assert.rejects(importGame(arena({ 'src/main.tsx': 'import "../../file"' }), {}, dir), /项目外/)
  await assert.rejects(importGame(arena({ 'src/main.tsx': 'const a = ;' }), {}, dir))
  assert.deepEqual(fs.readdirSync(dir), [])
})
test('Arena 的隐藏截图目录不参与编译，保留正式截图', async (t) => {
  const dir = root(t)
  const data = arena({ '.shots/': '', '.shots/gen29.png': 'draft', 'src/.cache/': '' })
  const { id } = await importGame(data, {}, dir)
  assert.ok(fs.existsSync(path.join(dir, id, 'play/index.html')))
  assert.equal(fs.readFileSync(path.join(dir, id, '截图/一.png'), 'utf8'), 'test screenshot')
  assert.ok(!fs.readdirSync(path.join(dir, id), { recursive: true }).some((p) => p.includes('.shots')))
})
test('原生 HTML 项目可使用 coolplay/game.json，保留内联脚本和资源', async (t) => {
  const dir = root(t)
  const data = arena({ 'package.json': null, 'index.html': '<script>window.ready=true</script>' })
  const result = await importGame(data, {}, dir)
  assert.equal(result.id, 'sky-hop')
  assert.match(fs.readFileSync(path.join(dir, 'sky-hop/play/index.html'), 'utf8'), /window.ready=true/)
})

test('从 TSX 离线打包 Three.js 与 postprocessing 后期效果', async (t) => {
  const dir = root(t)
  const data = arena({
    'src/main.tsx': `
      import { Scene, PerspectiveCamera } from 'three'
      import { EffectComposer, RenderPass, BloomEffect, EffectPass } from 'postprocessing'
      window.createEffects = renderer => {
        const camera = new PerspectiveCamera()
        const composer = new EffectComposer(renderer)
        composer.addPass(new RenderPass(new Scene(), camera))
        composer.addPass(new EffectPass(camera, new BloomEffect()))
        return composer
      }
    `,
  })
  const { id } = await importGame(data, {}, dir)
  const js = fs.readFileSync(path.join(dir, id, 'play/app0.js'), 'utf8')
  assert.match(js, /window\.createEffects/)
  assert.doesNotMatch(js, /from\s*["'](?:three|postprocessing)["']/)
})

test('从 TSX 导入 Fontsource 字体，输出 CSS、字体文件及授权文本', async (t) => {
  const dir = root(t)
  const data = arena({
    'src/main.tsx':
      'import "@fontsource/lilita-one"; import "@fontsource/nunito/600.css"; import "@fontsource/nunito/800.css";',
  })
  const { id } = await importGame(data, {}, dir)
  const play = path.join(dir, id, 'play')
  const css = fs.readFileSync(path.join(play, 'app0.css'), 'utf8')
  for (const font of ['lilita-one-latin-400', 'nunito-latin-600', 'nunito-latin-800'])
    assert.ok(css.includes(font))
  for (const [, asset] of css.matchAll(/url\("(\.\/assets\/[^"]+\.woff2?)"\)/g))
    assert.ok(fs.statSync(path.join(play, asset)).size > 0)
  for (const family of ['lilita-one', 'nunito'])
    assert.ok(fs.existsSync(path.join(play, 'licenses', family + '.txt')))
  await assert.rejects(
    importGame(
      arena({ 'src/main.tsx': 'import "@fontsource/nunito/../other.css"' }),
      { replace: id },
      dir,
    ),
    /尚未内置字体/,
  )
})
