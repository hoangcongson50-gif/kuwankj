import fs from 'node:fs'
import path from 'node:path'
import { catalog, validId } from './catalog.mjs'

export const homeId = '@homepage'
export const homeFile = 'homepage.json'

function validate(data) {
  const result = {}
  for (const key of ['carousel', 'recommended']) {
    const ids = data?.[key]
    if (
      !Array.isArray(ids) ||
      ids.some((id) => typeof id !== 'string' || !validId(id)) ||
      new Set(ids).size !== ids.length
    )
      throw Error('首页名单无效，同一栏不能重复添加游戏。')
    result[key] = ids
  }
  return result
}

export function homepage(cwd = '.') {
  const file = path.join(cwd, homeFile)
  if (!fs.lstatSync(file).isFile()) throw Error('首页设置必须为普通文件')
  return validate(JSON.parse(fs.readFileSync(file, 'utf8')))
}

export function saveHomepage({ previous, settings }, cwd = '.') {
  const current = homepage(cwd)
  if (JSON.stringify(current) !== JSON.stringify(validate(previous)))
    throw Error('首页设置已在其他窗口更改。请关闭设置，重新打开后再调整。')
  const next = validate(settings)
  const visible = new Set(catalog(path.join(cwd, 'games')).map((g) => g.id))
  for (const key of Object.keys(next)) {
    if (next[key].some((id) => !visible.has(id) && !current[key].includes(id)))
      throw Error('请先保存并上架所选游戏。')
  }
  const file = path.join(cwd, homeFile)
  const tmp = file + '.' + process.pid + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { flag: 'wx' })
  try {
    fs.renameSync(tmp, file)
  } finally {
    fs.rmSync(tmp, { force: true })
  }
  return next
}

// Keep catalog order chronological. A missing or hidden game retains its slot in the editor only.
export function publicCatalog(cwd = '.') {
  const settings = homepage(cwd)
  const ranks = (key) => new Map(settings[key].map((id, i) => [id, i + 1]))
  const carousel = ranks('carousel'),
    recommended = ranks('recommended')
  return catalog(path.join(cwd, 'games')).map((g) => ({
    ...g,
    featured: carousel.get(g.id) || 0,
    recommended: recommended.get(g.id) || 0,
  }))
}
