import fs from 'node:fs'
import path from 'node:path'
import { crc32 } from 'node:zlib'
import { fromBufferPromise } from 'yauzl'
import { safeFile, validId } from './catalog.mjs'
import { installGame } from './save.mjs'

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

function metadata(data) {
  let g
  try {
    g = JSON.parse(data.toString('utf8').replace(/^\uFEFF/, ''))
  } catch {
    throw Error('game.json 不是有效的 UTF-8 JSON 文件')
  }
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

export async function importGame(data, { filename = '', id = '', replace = '' } = {}, root = 'games') {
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
      if (name.endsWith('/')) {
        safeFile(name.slice(0, -1))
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
    // Arena exports the whole source tree. Only read the dedicated release folder
    // when present, even if the development project has its own game.json.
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
        throw Error('仅找到项目源码。请将后台的上架提示词发给 AI，生成上架目录后再点 Download。')
      throw Error(invalid)
    }
    for (const name of entries.keys()) safeFile(name)
    const manifest = manifests[0],
      prefix = manifest.slice(0, -'game.json'.length)
    if (manifests.slice(1).some((name) => !name.startsWith(prefix + 'play/')))
      throw Error('一次只能导入一款游戏，请分别打包')
    const config = entries.get(manifest)
    if (config.uncompressedSize > MiB) throw Error('game.json 超过 1 MiB')
    const g = metadata(await read(zip, config))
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
    return { id, replaced: exists, count: selected.size + 1, skipped: entries.size - selected.size - 1 }
  } finally {
    zip.close()
  }
}
