import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { catalog, bundle, safeFile } from './catalog.mjs'
import { save } from './save.mjs'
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
}
http
  .createServer(async (req, res) => {
    const send = (status, data, type = 'text/plain; charset=utf-8') => {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
      })
      res.end(data)
    }
    try {
      const host = req.headers.host
      if (!['127.0.0.1:' + port, 'localhost:' + port].includes(host)) return send(403, '只允许本机访问')
      const key = decodeURIComponent(new URL(req.url, 'http://' + host).pathname.slice(1))
      if (req.method === 'POST' && key === 'api/save') {
        if (req.headers.origin !== 'http://' + host || req.headers['x-editor'] !== 'coolplay')
          return send(403, '请通过管理页面操作')
        const chunks = []
        let total = 0
        for await (const chunk of req) {
          total += chunk.length
          if (total > 100 * 1024 * 1024) return send(413, '请将本次上传控制在 100 MB 以内')
          chunks.push(chunk)
        }
        const form = await new Response(Buffer.concat(chunks), {
          headers: { 'Content-Type': req.headers['content-type'] },
        }).formData()
        for (const f of form.values())
          if (typeof f !== 'string') f.content = new Uint8Array(await f.arrayBuffer())
        return send(200, save(form))
      }
      if (req.method !== 'GET') return send(405, '不支持的请求')
      if (key === 'api/games' || key === 'catalog.json')
        return send(200, JSON.stringify(catalog('games', key === 'api/games')), 'application/json')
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
      if (/^games\/[^/]+\/play\//.test(file)) res.setHeader('Access-Control-Allow-Origin', '*')
      send(
        200,
        fs.readFileSync(file),
        types[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream',
      )
    } catch (e) {
      send(400, e.message)
    }
  })
  .listen(port, '127.0.0.1', () => console.log('酷玩空间  http://127.0.0.1:' + port + '/'))
