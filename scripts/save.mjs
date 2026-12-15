import fs from 'node:fs'
import path from 'node:path'
import { validId, safeFile, check } from './catalog.mjs'

// Windows 文件索引器可能短暂占用刚刚写入或改名的文件夹。
function renameFolder(source, destination) {
  const wait = new Int32Array(new SharedArrayBuffer(4))
  for (let attempt = 0; ; attempt++) {
    try {
      return fs.renameSync(source, destination)
    } catch (error) {
      if (attempt >= 8 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error
      Atomics.wait(wait, 0, 0, 40 * (attempt + 1))
    }
  }
}

export function save(form, root = 'games', afterInstall) {
  const get = (k) => String(form.get(k) || '').trim()
  const id = get('id')
  if (!validId(id)) throw Error('请使用小写字母、数字和连字符作为游戏 ID')
  const dir = path.join(root, id)
  const exists = fs.existsSync(dir)
  if (exists && get('editing') !== id) throw Error('这个 ID 已被使用，请换一个')
  if (!exists && get('editing')) throw Error('找不到原游戏')
  const prepare = (stage) => {
    if (exists) fs.cpSync(dir, stage, { recursive: true })
    else fs.mkdirSync(stage)
    const g = exists
      ? JSON.parse(fs.readFileSync(path.join(stage, 'game.json'), 'utf8').replace(/^\uFEFF/, ''))
      : {}
    for (const key of ['title', 'subtitle', 'summary', 'description', 'date', 'prompt'])
      g[key] = get(key)
    g.tags = get('tags')
      .split(/[，,、\s]+/)
      .filter(Boolean)
    g.hidden = form.has('hidden')
    const write = (filename, file) => {
      const dest = path.join(stage, safeFile(filename))
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      fs.writeFileSync(dest, file.content)
      return filename
    }
    const picture = (prefix, f) => {
      const ext = path.extname(f.name).toLowerCase()
      if (!/^\.(png|jpe?g|webp|gif|avif)$/.test(ext)) throw Error('请选择图片文件')
      return write(prefix + ext, f)
    }
    for (const key of ['cover', 'icon', 'banner']) {
      if (get('remove-' + key)) delete g[key]
      if (form.get(key)?.size) g[key] = picture(key, form.get(key))
    }
    const shots = form.getAll('screenshots').filter((f) => f.size)
    if (shots.length || get('remove-screenshots'))
      g.screenshots = shots.map((f, i) => picture('shot-' + i, f))
    if (get('mode') === 'url') {
      g.url = get('url')
      delete g.entry
    } else {
      delete g.url
      const pages = form.getAll('pages')
      if (pages.length) {
        const paths = JSON.parse(get('paths'))
        if (paths.length !== pages.length || !paths.includes('index.html'))
          throw Error('请选择含 index.html 的游戏目录或单个 HTML 文件')
        fs.rmSync(path.join(stage, 'play'), { recursive: true, force: true })
        pages.forEach((file, i) => write('play/' + safeFile(paths[i]), file))
        g.entry = 'play/index.html'
      }
      if (!g.entry) throw Error('请添加网页游戏文件')
    }
    const project = form.get('project')
    if (get('remove-project')) {
      if (g.project === 'project.zip') fs.rmSync(path.join(stage, 'project.zip'), { force: true })
      delete g.project
    }
    if (project?.size) {
      if (!/\.zip$/i.test(project.name)) throw Error('请选择 ZIP 项目文件')
      g.project = write('project.zip', project)
    }
    g.bundle = !!g.entry && form.has('bundle') && !g.project
    return g
  }
  return installGame(root, id, exists, prepare, false, afterInstall)
}

export function installGame(root, id, exists, prepare, keepBackup = false, afterInstall) {
  if (!validId(id)) throw Error('游戏 ID 不正确')
  const dir = path.join(root, id)
  if (exists && fs.lstatSync(dir).isSymbolicLink()) throw Error('不能替换链接目录')
  const temp = fs.mkdtempSync(path.join(root, '.save-'))
  const stage = path.join(temp, 'new'),
    backup = path.join(temp, 'old')
  let committed = false
  try {
    const g = prepare(stage)
    check(g, stage)
    fs.writeFileSync(path.join(stage, 'game.json'), JSON.stringify(g, null, 2) + '\n')
    if (exists && keepBackup) {
      const copy = path.join(root, '..', '.coolplay-backups', id + '-' + Date.now())
      fs.cpSync(dir, copy, { recursive: true, errorOnExist: true, force: false })
    }
    if (exists) renameFolder(dir, backup)
    try {
      renameFolder(stage, dir)
      try {
        afterInstall?.()
      } catch (error) {
        renameFolder(dir, stage)
        throw error
      }
      committed = true
    } catch (e) {
      if (exists) renameFolder(backup, dir)
      throw e
    }
    return id
  } finally {
    if (committed || !fs.existsSync(backup))
      fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 })
  }
}
