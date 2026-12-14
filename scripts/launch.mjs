import { spawn } from 'node:child_process'
const base = 'http://127.0.0.1:4173/'
let exists = false
try {
  const response = await fetch(base, { signal: AbortSignal.timeout(1000) })
  exists = (await response.text()).includes('<title>酷玩空间</title>')
} catch {}
if (!exists) {
  process.env.PORT = '4173'
  await import('./server.mjs')
}
spawn('explorer.exe', [base], { windowsHide: true, stdio: 'ignore', detached: true }).unref()
if (!exists) console.log('保持此窗口开启即可使用网站。按 Ctrl+C 停止服务。')
