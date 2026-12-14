import { fork } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { safeFile } from './catalog.mjs'

const worker = fileURLToPath(new URL('./compiler-worker.mjs', import.meta.url))
const modules = fileURLToPath(new URL('../node_modules/', import.meta.url))

// Pass an in-memory project, never the working tree or a command from package.json.
export function compileGame(input) {
  return new Promise((resolve, reject) => {
    const child = fork(worker, [], {
      cwd: modules,
      windowsHide: true,
      silent: true,
      serialization: 'advanced',
      env: { NODE_ENV: 'production', SystemRoot: process.env.SystemRoot || '' },
      execArgv: [
        '--permission',
        '--allow-fs-read=' + modules,
        '--allow-fs-read=' + worker,
        '--max-old-space-size=768',
        '--disable-proto=throw',
      ],
    })
    let errors = ''
    const timer = setTimeout(() => {
      reject(Error('编译超过 120 秒，已停止。可改用预编译的 play 目录。'))
      child.kill()
    }, 120000)
    child.stderr.on('data', (chunk) => {
      errors = (errors + chunk).slice(-1500)
    })
    child.stdout.resume()
    child.on('error', reject)
    child.on('exit', (code) => {
      clearTimeout(timer)
      reject(Error(errors || '编译进程已退出，退出码 ' + code))
    })
    child.once('message', (result) => {
      try {
        if (result.error) throw Error(result.error)
        let total = 0
        for (const [name, bytes] of result.output) {
          safeFile(name)
          if (
            !Buffer.isBuffer(bytes) ||
            bytes.length >= 100 * 1024 ** 2 ||
            (total += bytes.length) > 250 * 1024 ** 2
          )
            throw Error('编译结果过大，请压缩游戏素材。')
        }
        if (!result.output.get('index.html')?.length) throw Error('编译未生成有效的入口网页')
        resolve(result.output)
      } catch (e) {
        reject(e)
      } finally {
        clearTimeout(timer)
        child.kill()
      }
    })
    child.send(input, (e) => {
      if (e) reject(e)
    })
  })
}
