// Only trusted, repository-pinned packages run in this process.
// Source modules are data in the "game" namespace and never enter Node's module loader.
import fs from 'node:fs'
import path from 'node:path'
import { parse, serialize } from 'parse5'
import esbuild from 'esbuild-wasm/lib/browser.js'
import enhancedResolve from 'enhanced-resolve'
import { compile } from 'tailwindcss'

const posix = path.posix
const modules = process.cwd()
const allowed = new Set([
  'react',
  'react-dom',
  'clsx',
  'tailwind-merge',
  'three',
  'postprocessing',
  'lucide-react',
  'zustand',
  'howler',
  'matter-js',
])
const resolveLib = enhancedResolve.create.sync({
  modules: [modules],
  extensions: ['.js', '.mjs', '.cjs', '.json'],
  mainFields: ['browser', 'module', 'main'],
  conditionNames: ['browser', 'import', 'default', 'production'],
  symlinks: false,
  descriptionFiles: ['package.json'],
})
const loaders = {
  '.ts': 'ts',
  '.tsx': 'tsx',
  '.mjs': 'js',
  '.js': 'jsx',
  '.jsx': 'jsx',
  '.json': 'json',
  '.css': 'css',
  '.glsl': 'text',
  '.frag': 'text',
  '.vert': 'text',
  '.txt': 'text',
}
const extensions = [
  '',
  '.tsx',
  '.ts',
  '.jsx',
  '.js',
  '.mjs',
  '.json',
  '/index.tsx',
  '/index.ts',
  '/index.jsx',
  '/index.js',
]
const external = /^(?:[a-z]+:|\/\/|#)/i

function projectPath(spec, importer = '') {
  const base = spec.startsWith('/') ? '' : posix.dirname(importer)
  const name = posix.normalize(posix.join(base, spec.replace(/^\/+/, '')))
  if (name.startsWith('../') || name === '..' || name.includes('\\'))
    throw Error('无法读取项目外的文件 ' + spec)
  return name
}
async function build(input) {
  const html = parse(input.get('index.html').toString())
  const output = new Map(),
    entries = {}
  const attr = (el, key) => el.attrs?.find((a) => a.name === key)
  let count = 0,
    styleCount = 0
  function visit(el) {
    const src = attr(el, 'src') || attr(el, 'href')
    if (el.tagName === 'base') throw Error('请去掉 HTML 中的 base 标签，使用相对路径。')
    if (src && !external.test(src.value)) {
      const file = projectPath(src.value.split(/[?#]/)[0])
      if (
        el.tagName === 'script' &&
        input.has(file) &&
        (attr(el, 'type')?.value === 'module' || /\.(tsx?|jsx)$/.test(file))
      ) {
        if (!attr(el, 'type')) el.attrs.push({ name: 'type', value: 'module' })
        else attr(el, 'type').value = 'module'
        const key = 'app' + count++
        entries[key] = './' + file
        src.value = './' + key + '.js'
      } else if (el.tagName === 'link' && attr(el, 'rel')?.value === 'stylesheet' && input.has(file)) {
        const key = 'style' + styleCount++
        entries[key] = './' + file
        src.value = './' + key + '.css'
      } else {
        if (src.value.startsWith('/')) src.value = '.' + src.value
        if (input.has(file)) output.set(file, input.get(file))
        else if (el.tagName === 'script' && !input.has('public/' + file))
          throw Error('缺少入口脚本 ' + file)
      }
    }
    for (const child of el.childNodes || []) visit(child)
  }
  visit(html)
  for (const [name, data] of input) {
    if (name.startsWith('public/') && name !== 'public/index.html') output.set(name.slice(7), data)
  }
  if (!count) {
    // Plain HTML games can have inline JS and assets with arbitrary subdirectories.
    if (input.has('package.json') && !htmlHasScript(html))
      throw Error('未找到浏览器入口，请提供静态 play/index.html')
    for (const [name, data] of input) {
      if (
        !name.startsWith('public/') &&
        !/^(package(-lock)?\.json|.*\.config\.\w+|tsconfig\.json)$/.test(name) &&
        /\.(html?|m?js|css|json|svg|webp|avif|png|jpe?g|gif|ico|wav|mp[34]|ogg|webm|woff2?|ttf|otf|glb|gltf|bin|wasm|glsl|frag|vert|atlas|ktx2)$/i.test(
          name,
        )
      )
        output.set(name, data)
    }
  }
  if (Object.keys(entries).length) {
    // Minimal browser globals give the Go WASM runtime a virtual filesystem.
    globalThis.self = {
      crypto,
      performance,
      TextEncoder,
      TextDecoder,
      Uint8Array,
      Array,
      Date,
      Object,
      Error,
      ArrayBuffer,
      DataView,
      Uint8ClampedArray,
    }
    const wasmModule = await WebAssembly.compile(
      fs.readFileSync(path.join(modules, 'esbuild-wasm/esbuild.wasm')),
    )
    await esbuild.initialize({ worker: false, wasmModule })
    let candidates
    async function styles(text) {
      if (!/@import\s+["']tailwindcss["']/.test(text)) return text
      if (!candidates) {
        const words = new Set()
        for (const [name, bytes] of input) {
          if (!/\.(html|tsx?|jsx?|mjs)$/.test(name)) continue
          for (const w of bytes.toString().split(/[\s"'<>={}\x60]+/)) {
            if (w && w.length <= 250) words.add(w)
            if (words.size > 150000) throw Error('Tailwind 样式候选项过多')
          }
        }
        candidates = [...words]
      }
      const base = fs.readFileSync(path.join(modules, 'tailwindcss/index.css'), 'utf8')
      const css = await compile(text.replace(/@import\s+["']tailwindcss["']\s*;?/g, () => base))
      return css.build(candidates)
    }
    const plugin = {
      name: 'coolplay',
      setup(api) {
        // Resolve only bundled font stylesheets and their own binary files.
        api.onResolve({ filter: /^@fontsource\// }, ({ path: spec }) => {
          const match = /^@fontsource\/(lilita-one|nunito)(?:\/([a-z0-9-]+\.css))?$/.exec(spec)
          if (!match) throw Error('尚未内置字体 ' + spec + '，请改用系统字体或项目内的字体文件。')
          const [, family, sheet = 'index.css'] = match
          return { namespace: 'font', path: family + '/' + sheet }
        })
        api.onResolve({ filter: /.*/, namespace: 'font' }, ({ path: spec, importer }) => {
          if (!/^\.\/files\/[a-z0-9-]+\.woff2?$/.test(spec)) throw Error('无效的字体文件 ' + spec)
          return { namespace: 'font', path: posix.join(posix.dirname(importer), spec) }
        })
        api.onLoad({ filter: /.*/, namespace: 'font' }, ({ path: file }) => {
          const family = file.split('/')[0]
          const target = path.join(modules, '@fontsource', file)
          if (!fs.existsSync(target)) throw Error('未安装对应的字体或字重 ' + file)
          const css = file.endsWith('.css')
          if (css) {
            output.set(
              'licenses/' + family + '.txt',
              fs.readFileSync(path.join(modules, '@fontsource', family, 'LICENSE')),
            )
          }
          return { contents: fs.readFileSync(target), loader: css ? 'css' : 'file' }
        })
        api.onResolve({ filter: /.*/ }, (args) => {
          const spec = args.path
          if (external.test(spec)) {
            if (/^(https?:|data:|\/\/|#)/i.test(spec)) return { path: spec, external: true }
            throw Error('不支持的模块协议 ' + spec)
          }
          const local = /^(\.|\/|@\/)/.test(spec)
          if (
            args.namespace !== 'lib' &&
            (local || args.kind === 'url-token' || args.kind === 'import-rule')
          ) {
            const [raw, query] = spec.split('?')
            const name = projectPath(raw.replace(/^@\//, '/src/'), args.importer)
            for (const ext of extensions) {
              if (input.has(name + ext))
                return { path: name + ext, namespace: 'game', suffix: query ? '?' + query : '' }
            }
            if (input.has('public/' + name)) return { path: 'public/' + name, namespace: 'game' }
            throw Error('找不到资源 ' + spec + '，请核对路径和大小写')
          }
          if (
            args.namespace !== 'lib' &&
            (!allowed.has(spec.split('/')[0]) ||
              !/^[-@\w./]+$/.test(spec) ||
              spec.split('/').some((s) => !s || s.startsWith('.')))
          )
            throw Error('暂不支持依赖 ' + spec + '。请让 AI 改用支持的库或提供预编译的 play/。')
          const base = args.namespace === 'lib' ? path.dirname(args.importer) : modules
          // This entry otherwise fans out into thousands of tiny WASM callbacks.
          const target =
            spec === 'lucide-react'
              ? path.join(modules, 'lucide-react/dist/cjs/lucide-react.js')
              : resolveLib(base, spec)
          if (!target || !target.startsWith(modules + path.sep)) throw Error('无法解析依赖 ' + spec)
          return { path: target, namespace: 'lib' }
        })
        api.onLoad({ filter: /.*/, namespace: 'lib' }, ({ path: file }) => {
          if (!/\.(m?js|cjs|json)$/.test(file)) throw Error('不支持的依赖文件 ' + file)
          return { contents: fs.readFileSync(file), loader: file.endsWith('.json') ? 'json' : 'js' }
        })
        api.onLoad({ filter: /.*/, namespace: 'game' }, async ({ path: name, suffix }) => {
          const loader =
            suffix === '?raw'
              ? 'text'
              : suffix === '?url'
                ? 'file'
                : loaders[posix.extname(name).toLowerCase()] || 'file'
          const data = input.get(name)
          return { contents: loader === 'css' ? await styles(data.toString()) : data, loader }
        })
      },
    }
    const result = await esbuild.build({
      entryPoints: entries,
      absWorkingDir: '/',
      outdir: '/web',
      entryNames: '[name]',
      assetNames: 'assets/[name]-[hash]',
      write: false,
      bundle: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      jsx: 'automatic',
      define: {
        'process.env.NODE_ENV': '"production"',
        'import.meta.env.BASE_URL': '"./"',
        'import.meta.env.PROD': 'true',
        'import.meta.env.DEV': 'false',
        'import.meta.env.MODE': '"production"',
      },
      logLevel: 'silent',
      minify: true,
      plugins: [plugin],
    })
    const head = html.childNodes
      .find((n) => n.tagName === 'html')
      .childNodes.find((n) => n.tagName === 'head')
    for (const file of result.outputFiles) {
      const name = posix.relative('/web', file.path)
      output.set(name, Buffer.from(file.contents))
      if (/^app\d+\.css$/.test(name))
        head.childNodes.push({
          nodeName: 'link',
          tagName: 'link',
          namespaceURI: head.namespaceURI,
          attrs: [
            { name: 'rel', value: 'stylesheet' },
            { name: 'href', value: './' + name },
          ],
          childNodes: [],
          parentNode: head,
        })
    }
  }
  output.set('index.html', Buffer.from(serialize(html)))
  return output
}
function htmlHasScript(node) {
  return node.tagName === 'script' || node.childNodes?.some(htmlHasScript)
}
process.once('message', async (input) => {
  try {
    process.send({ output: await build(input) })
  } catch (e) {
    process.send({ error: (e.errors?.map((v) => v.text).join('；') || e.message).slice(0, 600) })
  }
})
