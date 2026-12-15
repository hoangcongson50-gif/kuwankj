import fs from 'node:fs'
import path from 'node:path'
import { crc32 } from 'node:zlib'
import { fromBufferPromise } from 'yauzl'
import { safeFile, validId } from './catalog.mjs'
import { installGame } from './save.mjs'
import { compileGame } from './compiler.mjs'

const MiB = 1024 * 1024
const invalid = '请使用酷玩空间游戏包，包含 game.json、封面和 play/index.html 或在线链接。'
async function read(zip, entry) {
  const parts = []
  for await (const data of await zip.openReadStreamPromise(entry)) parts.push(data)
  const buf = Buffer.concat(parts)
  if (buf.length !== entry.uncompressedSize || crc32(buf) !== entry.crc32)
    throw Error('ZIP 文件校验失败：' + entry.fileName)
  return buf
}

function parseManifest(data, report) {
  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    throw Error('game.json 编码错误，请将文件另存为 UTF-8。')
  }
  try {
    return JSON.parse(text)
  } catch (error) {
    // Only repair one unescaped quoted phrase on a standalone prose field.
    // Never guess delimiters in paths, IDs, arrays or object structure.
    const phrase =
      /^([ \t]*"(?:description|summary|prompt)"[ \t]*:[ \t]*"(?:[^"\\\r\n]|\\.)*)"([\p{L}\p{M}\p{N} ·_-]{1,100})"((?:[^"\\\r\n]|\\.)*"[ \t]*,?[ \t]*)$/gmu
    const fixed = text.replace(phrase, '$1\\"$2\\"$3')
    if (fixed !== text) {
      try {
        const result = JSON.parse(fixed)
        report.repairedQuotes = true
        return result
      } catch {
        // Report the original error position so it matches the uploaded file.
      }
    }
    const at = error.message.match(/line (\d+) column (\d+)/)
    const where = at ? '第 ' + at[1] + ' 行第 ' + at[2] + ' 列' : ''
    throw Error('game.json ' + where + '格式错误，请检查双引号、逗号和换行符。')
  }
}

function metadata(data, report = {}) {
  const g = parseManifest(data, report)
  if (!g || typeof g !== 'object' || Array.isArray(g)) throw Error(invalid)
  for (const key of [
    'id',
    'title',
    'date',
    'cover',
    'icon',
    'banner',
    'subtitle',
    'description',
    'summary',
    'prompt',
    'url',
    'entry',
    'project',
  ]) {
    if (g[key] !== undefined && typeof g[key] !== 'string')
      throw Error('game.json 中的 ' + key + ' 应为文本')
  }
  if (g.screenshots !== undefined && !Array.isArray(g.screenshots))
    throw Error('screenshots 应为截图文件名数组')
  for (const key of ['hidden', 'bundle'])
    if (g[key] !== undefined && typeof g[key] !== 'boolean') throw Error(key + ' 应为 true 或 false')
  if (g.featured === true) g.featured = 1
  if (g.featured === false) g.featured = 0
  if (g.featured !== undefined && (!Number.isInteger(g.featured) || g.featured < 0))
    throw Error('推荐顺序 featured 应为非负整数')
  if (!g.cover) throw Error('game.json 缺少封面 cover')
  if (g.url && g.url !== g.url.trim()) g.url = g.url.trim()
  if (!g.url && !g.entry) g.entry = 'play/index.html'
  if (!g.date)
    g.date = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  if (g.project) g.bundle = false
  return g
}

export async function importGame(
  data,
  { filename = '', id = '', replace = '', shareSource = false } = {},
  root = 'games',
) {
  if (!data?.length || data.length > 100 * MiB) throw Error('请选择不超过 100 MiB 的 ZIP 包')
  const zip = await fromBufferPromise(data, { strictFileNames: true }).catch(() => {
    throw Error('无法打开 ZIP，请检查文件是否完整')
  })
  try {
    if (zip.entryCount > 5000) throw Error('ZIP 最多包含 5000 个条目')
    const entries = new Map(),
      keys = new Set()
    let size = 0
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName
      if (name.startsWith('__MACOSX/') || /(^|\/)\.DS_Store$/.test(name)) continue
      const type = (entry.externalFileAttributes >>> 16) & 0xf000
      if ((type && type !== 0x8000 && type !== 0x4000) || entry.isEncrypted())
        throw Error('不支持加密文件或链接：' + name)
      // Directory records are optional ZIP metadata. Only validated files create
      // folders, so an explicit .shots/ must behave like an implicit one.
      if (name.endsWith('/')) {
        if (entry.uncompressedSize) throw Error('ZIP 目录条目异常：' + name)
        continue
      }
      const key = name.normalize().toLowerCase()
      if (keys.has(key)) throw Error('压缩包中有重复文件：' + name)
      keys.add(key)
      size += entry.uncompressedSize
      if (size > 250 * MiB || entry.uncompressedSize >= 100 * MiB)
        throw Error('解压后总大小不能超过 250 MiB，单个文件须小于 100 MiB')
      entries.set(name, entry)
    }
    const sourceRoots = [...entries.keys()]
      .filter((name) => /^(?:[^/]+\/)?index\.html$/.test(name))
      .map((name) => name.slice(0, -10))
      .filter(
        (prefix) =>
          entries.has(prefix + 'coolplay/game.json') ||
          (entries.has(prefix + 'package.json') && !entries.has(prefix + 'game.json')),
      )
    const source = sourceRoots.find((prefix) => entries.has(prefix + 'coolplay/game.json'))
    const legacy = [...entries.keys()].some((k) => /(?:^|\/)coolplay\/[^/]+\/game\.json$/.test(k))
    if (source !== undefined || (!legacy && sourceRoots.length)) {
      if (sourceRoots.length > 1) throw Error('找到多个网页项目，请一次导入一款游戏')
      return await importSource(
        zip,
        entries,
        sourceRoots[0],
        data,
        { filename, id, replace, shareSource },
        root,
      )
    }
    // Backward compatibility for packages containing a precompiled play/ directory.
    const releases = [...entries.keys()].filter((name) =>
      /(?:^|\/)coolplay\/[^/]+\/game\.json$/.test(name),
    )
    if (releases.length > 1) throw Error('一次只能导入一款游戏，项目中有多个上架目录')
    if (releases.length) {
      const folder = safeFile(releases[0]).slice(0, -'game.json'.length)
      for (const name of entries.keys()) {
        if (!name.startsWith(folder)) entries.delete(name)
      }
    }
    const manifests = [...entries.keys()]
      .filter((n) => /(^|\/)game\.json$/.test(n))
      .sort((a, b) => a.length - b.length)
    if (!manifests.length) {
      if ([...entries.keys()].some((name) => /(^|\/)package\.json$/.test(name)))
        throw Error('源码项目缺少根目录 index.html。请提供完整前端项目，或预编译的 play/ 游戏包。')
      throw Error(invalid)
    }
    for (const name of entries.keys()) safeFile(name)
    const manifest = manifests[0],
      prefix = manifest.slice(0, -'game.json'.length)
    if (manifests.slice(1).some((name) => !name.startsWith(prefix + 'play/')))
      throw Error('一次只能导入一款游戏，请分别打包')
    const config = entries.get(manifest)
    if (config.uncompressedSize > MiB) throw Error('game.json 超过 1 MiB')
    const report = {}
    const g = metadata(await read(zip, config), report)
    const folder = prefix.split('/').at(-2)
    const stem = path
      .basename(filename)
      .replace(/\.zip$/i, '')
      .toLowerCase()
    id = id.trim() || g.id || folder || stem
    delete g.id
    if (!validId(id)) return { ask: true, id: '', title: g.title }
    const assets = [g.cover, g.banner, g.icon, g.project, ...(g.screenshots || []), g.entry].filter(
      Boolean,
    )
    for (const file of assets) {
      if (!entries.has(prefix + safeFile(file)))
        throw Error('游戏包缺少 ' + file + '，请核对文件名及大小写')
    }
    const exists = fs.existsSync(path.join(root, id))
    if (exists && replace !== id) return { ask: true, id, title: g.title }
    const selected = new Map()
    for (const [name, entry] of entries) {
      if (!name.startsWith(prefix)) continue
      const rel = name.slice(prefix.length)
      if (!assets.includes(rel) && !(g.entry && rel.startsWith('play/'))) continue
      if (/(^|\/)node_modules\/|\.(pem|pfx|key|log)$/i.test(rel))
        throw Error('请移除开发依赖、密钥或日志：' + rel)
      selected.set(rel, await read(zip, entry))
    }
    if (g.entry && !selected.get(g.entry)?.length) throw Error('游戏入口不能为空')
    installGame(
      root,
      id,
      exists,
      (stage) => {
        fs.mkdirSync(stage)
        for (const [file, bytes] of selected) {
          const target = path.join(stage, file)
          fs.mkdirSync(path.dirname(target), { recursive: true })
          fs.writeFileSync(target, bytes, { flag: 'wx' })
        }
        return g
      },
      true,
    )
    return {
      id,
      replaced: exists,
      count: selected.size + 1,
      skipped: entries.size - selected.size - 1,
      ...report,
    }
  } finally {
    zip.close()
  }
}

// A fresh project is compiled on every import. No compiler output is installed until
// the metadata, asset references and the entire build have passed validation.
async function importSource(zip, entries, prefix, original, options, root) {
  const start = performance.now()
  const share = options.shareSource === true || options.shareSource === '1'
  const unsafe =
    /(^|\/)(?:\.env[^/]*|\.git|\.npmrc|\.netrc|\.ssh|node_modules|id_rsa|id_ed25519)(?:\/|$)|\.(?:pem|key|pfx|p12|log)$/i
  const source = new Map(),
    selected = new Map()
  const manifest = entries.get(prefix + 'coolplay/game.json')
  const fallback = !manifest
  const entry = entries.get(prefix + 'index.html')
  if (entry.uncompressedSize > 16 * MiB || manifest?.uncompressedSize > MiB)
    throw Error('入口 HTML 或上架信息过大')
  const html = await read(zip, entry)
  const report = {}
  let g
  if (manifest) {
    g = metadata(await read(zip, manifest), report)
    if (g.url || g.project || g.entry !== 'play/index.html')
      throw Error('源码上架只需描述游戏和素材，请删除 url、project 与自定义 entry')
  } else {
    const title =
      html
        .toString()
        .match(/<title[^>]*>([^<]{1,150})<\/title>/i)?.[1]
        .trim() || '未命名游戏'
    g = metadata(
      Buffer.from(JSON.stringify({ title, description: title, tags: ['小游戏'], cover: 'cover.webp' })),
    )
    selected.set('cover.webp', fs.readFileSync(new URL('../site/avatar.webp', import.meta.url)))
  }
  const stem = path
    .basename(options.filename)
    .replace(/\.zip$/i, '')
    .toLowerCase()
  const id = options.id.trim() || g.id || stem || prefix.split('/')[0]
  delete g.id
  if (!validId(id)) return { ask: true, id: '', title: g.title }
  const exists = fs.existsSync(path.join(root, id))
  if (exists && options.replace !== id) return { ask: true, id, title: g.title }
  if (!fallback) {
    for (const name of new Set([g.cover, g.icon, g.banner, ...(g.screenshots || [])].filter(Boolean))) {
      const asset = entries.get(prefix + 'coolplay/' + safeFile(name))
      if (!asset || name.startsWith('play/') || !asset.uncompressedSize)
        throw Error('请检查 coolplay/' + name + ' 是否存在且大小写一致')
      selected.set(name, await read(zip, asset))
    }
  }
  for (const [key, file] of entries) {
    if (unsafe.test(key)) {
      if (share) throw Error('发现不宜公开的文件 ' + key + '。请清理源码或关闭「提供源码下载」。')
      continue
    }
    if (!key.startsWith(prefix)) continue
    const name = key.slice(prefix.length)
    if (/^(coolplay|dist|build|coverage)\//.test(name) || /(^|\/)\.[^/]+/.test(name)) continue
    safeFile(name)
    if (name === 'package-lock.json' || name === 'yarn.lock' || name === 'pnpm-lock.yaml') continue
    if (name === 'index.html') source.set(name, html)
    else source.set(name, await read(zip, file))
  }
  const begin = performance.now()
  const output = await compileGame(source)
  const compileMs = Math.round(performance.now() - begin)
  for (const [key, bytes] of output) selected.set('play/' + key, bytes)
  g.bundle = false
  if (share) {
    if (original.length >= 100 * MiB) throw Error('向仓库上传的源码 ZIP 必须小于 100 MiB')
    g.project = 'project.zip'
    selected.set(g.project, original)
  }
  installGame(
    root,
    id,
    exists,
    (stage) => {
      fs.mkdirSync(stage)
      for (const [file, bytes] of selected) {
        const target = path.join(stage, safeFile(file))
        fs.mkdirSync(path.dirname(target), { recursive: true })
        fs.writeFileSync(target, bytes, { flag: 'wx' })
      }
      return g
    },
    true,
  )
  return {
    id,
    replaced: exists,
    count: selected.size + 1,
    compiled: true,
    compileMs,
    elapsedMs: Math.round(performance.now() - start),
    fallback,
    shared: share,
    ...report,
  }
}
