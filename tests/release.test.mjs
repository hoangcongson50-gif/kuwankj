import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { publisher } from '../scripts/release.mjs'
test('隔离仓库仅推送所选游戏，拒绝旧清单，支持失败重试', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coolplay-release-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }))
  const cwd = path.join(tmp, 'project'),
    remote = path.join(tmp, 'remote.git')
  fs.mkdirSync(cwd)
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()
  git('init', '--bare', '-b', 'main', remote)
  git('init', '-b', 'main')
  git('config', 'user.name', 'Integration Test')
  git('config', 'user.email', 'test@example.com')
  git('config', 'commit.gpgSign', 'false')
  git('remote', 'add', 'origin', remote)
  function write(name, data = '{}') {
    const file = path.join(cwd, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, data)
  }
  write('scripts/build.mjs', 'console.log("build")')
  git('add', 'scripts')
  git('commit', '-m', 'init')
  git('push', '-u', 'origin', 'main')
  const { preview, publish } = publisher(cwd)
  write('games/other/game.json')
  git('add', 'games/other')
  write('games/demo/game.json')
  const old = await preview('demo')
  write('games/demo/cover.png')
  await assert.rejects(publish('demo', old.stamp), /文件已变化/)
  const plan = await preview('demo')
  assert.equal(plan.changes.length, 2)
  const result = await publish('demo', plan.stamp)
  assert.equal(result.sha, git('rev-parse', 'origin/main'))
  assert.equal(git('ls-tree', '-r', '--name-only', 'origin/main', '--', 'games/other'), '')
  assert.equal(git('diff', '--cached', '--name-only'), 'games/other/game.json')
  assert.equal((await preview('demo')).changes.length, 0)
  write('games/demo/game.json', '{"title":"changed"}')
  fs.unlinkSync(path.join(cwd, 'games/demo/cover.png'))
  git('remote', 'set-url', '--push', 'origin', path.join(tmp, 'missing.git'))
  await assert.rejects(publish('demo', (await preview('demo')).stamp), /推送未完成/)
  git('remote', 'set-url', '--push', 'origin', remote)
  const retry = await preview('demo')
  assert.equal(retry.retry, true)
  const head = git('rev-parse', 'HEAD')
  await publish('demo', retry.stamp)
  assert.equal(head, git('rev-parse', 'origin/main'))
  assert.equal(git('ls-tree', '-r', '--name-only', 'origin/main', '--', 'games'), 'games/demo/game.json')
})
