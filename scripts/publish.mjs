import { execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] }).trim()
const stop = (message) => {
  console.log(message)
  process.exit(1)
}
const branch = git('branch', '--show-current')
if (!['main', 'master'].includes(branch)) stop('请在 main 或 master 分支发布。')
if (!git('remote').split(/\r?\n/).includes('origin'))
  stop('尚未关联远程仓库。请先按 README 完成首次部署。')
if (!git('ls-files', '--', 'site/index.html') || !git('branch', '-r', '--list', 'origin/' + branch))
  stop('请先完成首次部署。')
if (git('status', '--porcelain', '--', '.', ':(exclude)games'))
  stop('网站还有游戏以外的改动。请先单独处理这些改动。')
if (git('rev-list', '--count', 'origin/' + branch + '..HEAD') !== '0')
  stop('当前分支有尚未推送的提交，请先检查并单独推送。')
const changes = git('-c', 'core.quotepath=false', 'status', '--short', '-uall', '--', 'games')
if (!changes) stop('没有待发布的游戏更新。')
await import('./build.mjs')
console.log(changes)
const rl = createInterface({ input: process.stdin, output: process.stdout })
const choice = await rl.question(
  '以上文件（含下架游戏）将提交并推送到 origin/' + branch + '。确认已检查内容，输入 YES 发布  ',
)
rl.close()
if (choice.trim() !== 'YES') stop('已取消发布。')
git('add', '-A', '--', 'games')
console.log(git('commit', '-m', '更新酷玩空间游戏库', '--', 'games'))
git('push', 'origin', branch)
console.log('已推送。可在仓库的 Actions 页面查看部署进度。')
