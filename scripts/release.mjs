import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { validId, files } from './catalog.mjs'
import { homeId, homeFile, homepage } from './homepage.mjs'

const target = (id) => (id === homeId ? homeFile : 'games/' + id)
const subject = (id, paths) =>
  paths.length === 2
    ? '发布酷玩空间游戏和首页设置 ' + id
    : paths[0] === homeFile
      ? '更新酷玩空间首页轮播与推荐'
      : '发布酷玩空间游戏 ' + id

const run = promisify(execFile)
const clean = (message) => message.replace(/https?:\/\/\S+@/gi, 'https://').slice(-900)

export function publisher(cwd = process.cwd()) {
  const options = {
    cwd,
    windowsHide: true,
    timeout: 120000,
    maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
  }
  async function git(...args) {
    try {
      return (await run('git', ['-c', 'core.quotepath=false', ...args], options)).stdout.trimEnd()
    } catch (e) {
      throw Error(clean(e.stderr || 'Git 操作失败，请检查 Git 安装与网络。'))
    }
  }
  async function preview(id) {
    if (id !== homeId && (typeof id !== 'string' || !validId(id))) throw Error('无效的游戏 ID')
    const dir = target(id)
    const absolute = path.join(cwd, dir)
    if (id === homeId) homepage(cwd)
    else if (!fs.existsSync(path.join(absolute, 'game.json')) || fs.lstatSync(absolute).isSymbolicLink())
      throw Error('请先将游戏保存到本机')
    const branch = await git('branch', '--show-current')
    if (!['main', 'master'].includes(branch)) throw Error('请在 main 或 master 分支发布')
    const origin = await git('remote', 'get-url', '--push', 'origin')
    const repo = origin.match(
      /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/i,
    )?.[1]
    const head = await git('rev-parse', 'HEAD')
    const upstream = 'origin/' + branch
    const remote = await git('rev-parse', '--verify', upstream).catch(() => {
      throw Error('请先完成首次部署')
    })
    const scope = id === homeId ? [homeFile] : [dir, homeFile]
    const targets = (names) =>
      scope.filter((p) => names.some((name) => (p === homeFile ? name === p : name.startsWith(p + '/'))))
    let previous = []
    if ((await git('rev-list', '--count', upstream + '..HEAD')) !== '0') {
      // Only retry a single editor commit confined to the current selection.
      previous = (await git('diff', '--no-renames', '--name-status', remote, head))
        .split('\n')
        .filter(Boolean)
      const names = previous.map((line) => line.slice(2))
      const paths = targets(names)
      if (
        (await git('show', '-s', '--format=%P', head)) !== remote ||
        !paths.length ||
        names.some((name) => !targets([name]).length) ||
        (await git('show', '-s', '--format=%s', head)) !== subject(id, paths)
      )
        throw Error('本机有未推送的提交，请先重试对应游戏或首页设置的发布，或检查 Git 分支。')
    }
    const changes = (await git('status', '--porcelain=v1', '--no-renames', '-uall', '--', ...scope))
      .split('\n')
      .filter(Boolean)
    const paths = targets([
      ...previous.map((line) => line.slice(2)),
      ...changes.map((line) => line.slice(3)),
    ])
    if (paths.includes(homeFile)) homepage(cwd)
    // Unrelated fast-forward updates must not invalidate this game's reviewed file list.
    const hash = createHash('sha256').update(JSON.stringify({ id, branch, origin, changes, previous }))
    for (const line of changes) {
      const name = line.slice(3)
      if (!targets([name]).length) throw Error('文件路径不受支持：' + name)
      const file = path.join(cwd, name)
      if (fs.existsSync(file)) {
        if (!fs.lstatSync(file).isFile()) throw Error('只允许发布普通文件')
        hash.update(fs.readFileSync(file))
      }
    }
    return {
      id,
      repo,
      branch,
      paths,
      retry: previous.length > 0,
      changes: [...previous, ...changes],
      stamp: hash.digest('hex'),
    }
  }

  async function publish(id, stamp) {
    const before = await preview(id)
    if (!before.changes.length) throw Error('没有待发布的改动')
    if (stamp !== before.stamp) throw Error('文件已变化，请刷新并核对后发布')
    const branch = before.branch
    const dir = target(id)
    const paths = before.paths
    if (await git('diff', '--cached', '--name-only', '--', ...paths))
      throw Error('已有暂存的 Git 更改，请先检查暂存区。')
    await git('fetch', '--no-tags', 'origin', branch)
    const remote = 'origin/' + branch
    if ((await git('rev-list', '--count', 'HEAD..' + remote)) !== '0') {
      if (
        before.retry ||
        (await git('rev-list', '--count', remote + '..HEAD')) !== '0' ||
        (await git('diff', '--name-only', 'HEAD', remote, '--', ...paths))
      )
        throw Error('远程也有相同文件的更新或分支已分叉。请先合并改动，未覆盖任何远程文件。')
      if (await git('diff', '--name-only', 'HEAD', remote, '--', '.', ':(exclude)games'))
        throw Error('远程网站程序有更新。请先同步项目并重启后台，再发布游戏。')
      await git('merge', '--ff-only', '--no-overwrite-ignore', remote)
    }
    const plan = await preview(id)
    if (plan.stamp !== stamp) throw Error('提交状态已变化，请刷新页面确认。')
    if (!plan.changes.length) throw Error('没有需要推送的更改')
    if (paths.includes(homeFile)) {
      const tracked = new Set(
        (await git('ls-tree', '-r', '--name-only', remote, '--', 'games')).split('\n'),
      )
      const missing = [...new Set(Object.values(homepage(cwd)).flat())].filter(
        (key) => !(id === key && paths.includes(dir)) && !tracked.has('games/' + key + '/game.json'),
      )
      if (missing.length) throw Error('请先发布以下游戏，或从首页名单移除后重试：' + missing.join('、'))
    }
    if (id !== homeId && paths.includes(dir)) files(path.join(cwd, dir))
    if (await git('ls-files', '-o', '-i', '--exclude-standard', '--', ...paths))
      throw Error('游戏目录中存在 Git 忽略的文件，请先清理或调整文件名。')
    try {
      await run(process.execPath, ['scripts/build.mjs'], options)
    } catch (e) {
      throw Error('构建失败，未推送。' + clean(e.stderr || ''))
    }
    if ((await preview(id)).stamp !== stamp) throw Error('构建期间文件已变化，请刷新页面')
    if (await git('status', '--porcelain', '--', ...paths)) {
      if (plan.retry) throw Error('上次推送尚未完成且文件再次变更，请先在 Git 中同步。')
      await git('add', '--intent-to-add', '--', ...paths)
      await git('commit', '--only', '-m', subject(id, paths), '--', ...paths)
    }
    const sha = await git('rev-parse', 'HEAD')
    const ready = await preview(id)
    if (!ready.retry) throw Error('提交状态已变化，请刷新页面查看')
    try {
      await git('push', 'origin', sha + ':refs/heads/' + branch)
    } catch (e) {
      throw Error('已在本机提交，推送未完成。检查网络和 Git 登录后可重试。' + e.message)
    }
    return { sha, repo: plan.repo, branch, id, paths }
  }
  return { preview, publish }
}
