import fs from 'node:fs'
import path from 'node:path'
import { zipSync } from 'fflate'

export const validId = (s) =>
  /^[a-z0-9][a-z0-9-]{0,59}$/.test(s) && !/^(con|prn|aux|nul|com\d|lpt\d)$/.test(s)
export function safeFile(name) {
  if (
    typeof name !== 'string' ||
    name
      .split('/')
      .some(
        (part) =>
          !part || /^[.]|[. ]$|[<>:"\\|?*\x00-\x1f]|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part),
      )
  )
    throw Error('不支持的文件路径 ' + name)
  return name
}
export function check(g, dir) {
  if (
    !g.title?.trim() ||
    !g.description?.trim() ||
    !Array.isArray(g.tags) ||
    !g.tags.length ||
    g.tags.some((t) => !t.trim())
  )
    throw Error('请填写名称、介绍和分类')
  if (!Number.isFinite(Date.parse(g.date))) throw Error('请填写发布日期')
  if (!!g.url === !!g.entry) throw Error('请选择一种游戏入口')
  if (g.url && (!/^https?:\/\//i.test(g.url) || !URL.canParse(g.url)))
    throw Error('请输入完整的 http 或 https 链接')
  if (g.entry && g.entry !== 'play/index.html') throw Error('站内游戏入口应为 play/index.html')
  if (g.bundle && !g.entry) throw Error('外部游戏请单独上传 ZIP')
  if (g.project && !g.project.endsWith('.zip')) throw Error('项目文件需要 ZIP 格式')
  const images = [g.cover, ...[g.icon, g.banner].filter(Boolean), ...(g.screenshots || [])]
  if (images.some((s) => !/[.](png|webp|jpe?g|gif|avif)$/i.test(s)))
    throw Error('需要有效的封面和图片格式')
  for (const file of [...images, g.entry, g.project].filter(Boolean)) {
    const target = path.join(dir, safeFile(file))
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) throw Error('找不到文件 ' + file)
  }
  if (!g.cover) throw Error('请上传封面')
}
export function catalog(root = 'games', all = false) {
  const result = []
  for (const id of fs.readdirSync(root)) {
    const dir = path.join(root, id)
    if (!fs.statSync(dir).isDirectory() || id.startsWith('.')) continue
    try {
      if (!validId(id)) throw Error('游戏目录请使用小写字母、数字或连字符')
      const g = JSON.parse(fs.readFileSync(path.join(dir, 'game.json'), 'utf8').replace(/^\uFEFF/, ''))
      if (g.hidden && !all) continue
      check(g, dir)
      if (all && g.entry) g.playCount = files(path.join(dir, 'play')).length
      result.push({ ...g, id, ...(!all && g.bundle ? { project: 'source.zip' } : {}) })
    } catch (e) {
      throw Error(id + ' / ' + e.message)
    }
  }
  return result.sort(
    (a, b) => Date.parse(b.date) - Date.parse(a.date) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
}
export function files(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).flatMap((f) => {
    if (f.isSymbolicLink()) throw Error('游戏目录不能包含符号链接')
    if (!f.isFile()) return []
    const name = path.relative(dir, path.join(f.parentPath, f.name)).split(path.sep).join('/')
    return [safeFile(name)]
  })
}
export function bundle(dir) {
  const data = Object.fromEntries(
    files(dir).map((file) => [file, fs.readFileSync(path.join(dir, file))]),
  )
  return zipSync(data, { level: 4 })
}
