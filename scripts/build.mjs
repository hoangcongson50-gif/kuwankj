import fs from 'node:fs'
import { bundle, files } from './catalog.mjs'
import { publicCatalog } from './homepage.mjs'
const games = publicCatalog()
fs.rmSync('dist', { force: true, recursive: true })
fs.cpSync('site', 'dist', { recursive: true })
for (const g of games) {
  const src = 'games/' + g.id,
    dest = 'dist/' + src
  fs.mkdirSync(dest, { recursive: true })
  for (const file of [
    g.cover,
    g.banner,
    g.icon,
    ...(g.screenshots || []),
    !g.bundle && g.project,
  ].filter(Boolean)) {
    fs.cpSync(src + '/' + file, dest + '/' + file)
  }
  if (g.entry) {
    files(src + '/play')
    fs.cpSync(src + '/play', dest + '/play', { recursive: true })
    if (g.bundle) fs.writeFileSync(dest + '/source.zip', bundle(src + '/play'))
  }
}
fs.writeFileSync('dist/catalog.json', JSON.stringify(games))
console.log('构建完成，共 ' + games.length + ' 款游戏')
