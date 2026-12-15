import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { catalog, bundle, safeFile } from './catalog.mjs'
import { save } from './save.mjs'
import { importGame } from './import.mjs'
import { publisher } from './release.mjs'
import { homepage, saveHomepage, publicCatalog } from './homepage.mjs'
const releases = publisher()
let busy = false
const port = Number(process.env.PORT || 4173)
const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  avif: 'image/avif',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  zip: 'application/zip',
  wasm: 'application/wasm',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  woff2: 'font/woff2',
  woff: 'font/woff',
}
// Serve local games from a separate origin, including when opened in a new tab.
const player = http.createServer((req, res) => serve(req, res, true))
const editor = http.createServer((req, res) => serve(req, res, false))
async function serve(req, res, runtime) {
  const send = (status, data, type = 'text/plain; charset=utf-8') => {
    res.writeHead(status, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(!runtime && { 'X-Frame-Options': 'DENY' }),
    })
    res.end(data)
  }
  try {
    const host = req.headers.host
    const currentPort = runtime ? player.address().port : port
    if (!['127.0.0.1:' + currentPort, 'localhost:' + currentPort].includes(host))
      return send(403, '只允许本机访问')
    const url = new URL(req.url, 'http://' + host)
    const key = decodeURIComponent(url.pathname.slice(1))
    const play = /^games\/[a-z0-9-]+\/play\//.test(key)
    if (runtime && (!play || req.method !== 'GET')) return send(404, '文件不存在')
    if (
      !runtime &&
      req.method === 'POST' &&
      ['api/save', 'api/import', 'api/publish', 'api/homepage'].includes(key)
    ) {
      if (req.headers.origin !== 'http://' + host || req.headers['x-editor'] !== 'coolplay')
        return send(403, '请通过管理页面操作')
      if (busy) return send(409, '后台正在处理其他操作，请稍后重试')
      busy = true
      try {
        const chunks = []
        let total = 0
        for await (const chunk of req) {
          total += chunk.length
          if (total > 100 * 1024 * 1024) return send(413, '请将本次上传控制在 100 MB 以内')
          chunks.push(chunk)
        }
        const body = Buffer.concat(chunks)
        if (key === 'api/homepage')
          return send(200, JSON.stringify(saveHomepage(JSON.parse(body.toString('utf8')))), types.json)
        if (key === 'api/publish') {
          const { id, stamp } = JSON.parse(body.toString('utf8'))
          return send(200, JSON.stringify(await releases.publish(id, stamp)), types.json)
        }
        if (key === 'api/import') {
          const result = await importGame(body, Object.fromEntries(url.searchParams))
          return send(200, JSON.stringify(result), types.json)
        }
        const form = await new Response(body, {
          headers: { 'Content-Type': req.headers['content-type'] },
        }).formData()
        for (const f of form.values())
          if (typeof f !== 'string') f.content = new Uint8Array(await f.arrayBuffer())
        const home = form.get('homepage')
        return send(200, save(form, 'games', home ? () => saveHomepage(JSON.parse(home)) : undefined))
      } finally {
        busy = false
      }
    }
    if (req.method !== 'GET') return send(405, '不支持的请求')
    if (key === 'api/release')
      return send(200, JSON.stringify(await releases.preview(url.searchParams.get('id'))), types.json)
    if (key === 'api/homepage') return send(200, JSON.stringify(homepage()), types.json)
    if (key === 'api/games' || key === 'catalog.json')
      return send(
        200,
        JSON.stringify(key === 'api/games' ? catalog('games', true) : publicCatalog()),
        types.json,
      )
    if (!key || key === 'index.html') {
      const html = fs
        .readFileSync('site/index.html', 'utf8')
        .replace(
          '<!--local-->',
          '<a href="/admin/" class="admin-link" title="管理游戏" aria-label="管理游戏">',
        )
        .replace('<!--endlocal-->', '</a>')
      return send(200, html, types.html)
    }
    if (key === 'admin' || key === 'admin/')
      return send(200, fs.readFileSync('admin/index.html'), types.html)
    const archive = /^games\/([a-z0-9-]+)\/source\.zip$/.exec(key)
    if (archive && catalog().find((g) => g.id === archive[1])?.bundle)
      return send(200, bundle('games/' + archive[1] + '/play'), types.zip)
    const file = (/^(games|admin)\//.test(key) ? '' : 'site/') + safeFile(key)
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(404, '文件不存在')
    if (play && !runtime) {
      res.writeHead(302, {
        Location:
          'http://127.0.0.1:' +
          player.address().port +
          '/' +
          key.split('/').map(encodeURIComponent).join('/') +
          url.search,
        'Cache-Control': 'no-store',
      })
      return res.end()
    }
    if (runtime) res.setHeader('Access-Control-Allow-Origin', '*')
    else if (file.startsWith('games/'))
      res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'")
    send(
      200,
      fs.readFileSync(file),
      types[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream',
    )
  } catch (e) {
    send(400, e.message)
  }
}
player.listen(0, '127.0.0.1', () =>
  editor.listen(port, '127.0.0.1', () => console.log('酷玩空间  http://127.0.0.1:' + port + '/')),
)
