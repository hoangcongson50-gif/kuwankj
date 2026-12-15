const $ = (selector) => document.querySelector(selector)
const main = $('main'),
  dialog = $('dialog'),
  search = $('input')
const paths = {
  pause: '<path stroke-width="3" d="M8 5v14M16 5v14"/>',
  search: '<circle cx="10" cy="10" r="7.5"/><path d="m16 16 5 5"/>',
  back: '<path d="M21 12H3m8-8-8 8 8 8"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  play: '<path fill="currentColor" stroke="none" d="M5 3Q5 1 7 2L22 11Q23 12 22 13L7 22Q5 23 5 21Z"/>',
  star: '<path fill="currentColor" stroke="none" d="M12 0Q13 11 24 12Q13 13 12 24Q11 13 0 12Q11 11 12 0"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6M3 3l6 6m6 6 6 6m0-18-6 6m-6 6-6 6"/>',
  share:
    '<circle cx="5" cy="12" r="3.2"/><circle cx="19" cy="5" r="3.2"/><circle cx="19" cy="19" r="3.2"/><path d="m8 10.5 8-4m-8 7 8 4"/>',
  copy: '<rect x="3" y="6" width="14" height="16" rx="2"/><path d="M8 6V4a2 2 0 0 1 2-2h9q2 0 2 2v12q0 2-2 2h-2"/>',
  link: '<path d="m10 7 3-3a5 5 0 0 1 7 7l-4 4q-4 3-7-1M14 17l-3 3a5 5 0 0 1-7-7l4-4q4-3 7 1"/>',
  folder: '<path d="M2 19V5q0-2 2-2h5l3 3h8q2 0 2 2v11q0 2-2 2H4q-2 0-2-2Z"/>',
  download: '<path d="M12 2v13m-6-6 6 6 6-6M3 16v4h18v-4"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
}
const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const base = location.href.split('#')[0]
const route = (id) => '#/game/' + id
const play = (g) => g.url || '#/play/' + g.id
const asset = (g, key) => 'games/' + g.id + '/' + key.split('/').map(encodeURIComponent).join('/')
const playButton = (g) =>
  `<a class="btn primary" href="${esc(play(g))}" ${g.url ? 'target="_blank" rel="noopener"' : ''}>${icon('play')}立即游玩</a>`
const arrow = (direction, label) =>
  `<button class="round ${direction}" aria-label="${label}">${icon(direction)}</button>`
const categories = ['首页', '推荐', '最新', '小游戏', '3D', '2D', '恐怖', '像素']
const categoryURL = (c) => (c === '首页' ? '#/' : '#/list/' + encodeURIComponent(c))
$('nav').innerHTML = categories.map((c) => `<a href="${categoryURL(c)}">${c}</a>`).join('')
$('.search span').innerHTML = icon('search')
let games = [],
  featured = [],
  recommended = [],
  slide = 0,
  paused = matchMedia('(prefers-reduced-motion: reduce)').matches,
  cleanup,
  timer
function toast(text) {
  $('#toast').textContent = text
  clearTimeout(timer)
  timer = setTimeout(() => ($('#toast').textContent = ''), 2200)
}
async function copy(value) {
  try {
    await navigator.clipboard.writeText(value)
    toast('已复制到剪贴板')
  } catch {
    showDialog('<h3>请手动复制</h3><textarea readonly>' + esc(value) + '</textarea>')
    $('dialog textarea').select()
  }
}
function showDialog(content, kind = '') {
  dialog.className = kind
  dialog.innerHTML =
    '<button class="round close" aria-label="关闭">' + icon('close') + '</button>' + content
  $('.close').onclick = () => dialog.close()
  if (!dialog.open) dialog.showModal()
}
dialog.onclick = (e) => {
  if (e.target === dialog && dialog.classList.contains('viewer')) dialog.close()
}
function cards(list, dates = false) {
  return list.length
    ? `<div class="grid">${list
        .map(
          (g) => `<a class="card" href="${route(g.id)}">
    <div><img src="${asset(g, g.cover)}" alt="" loading="lazy"><span class="card-arrow">${icon('right')}</span></div>
    <section><h3>${esc(g.title)}</h3><p>${esc(g.tags.slice(0, 2).join('  ·  '))}</p>
    ${dates ? `<time>${esc(g.date.slice(0, 10).replaceAll('-', '.'))}</time>` : ''}</section></a>`,
        )
        .join('')}</div>`
    : '<div class="empty">暂无匹配的游戏<a href="#/">返回首页</a></div>'
}
function swipe(element, move) {
  let start
  element.ontouchstart = (e) => {
    start = e.touches.length === 1 ? e.touches[0] : null
  }
  element.ontouchend = (e) => {
    if (!start) return
    const end = e.changedTouches[0],
      dx = end.clientX - start.clientX
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(end.clientY - start.clientY) * 1.5) {
      if (e.cancelable) e.preventDefault()
      move(dx > 0 ? -1 : 1)
    }
    start = null
  }
}
function hero() {
  const box = $('.hero')
  function draw() {
    const g = featured[slide]
    const old = box.querySelector('.slide')
    if (old) {
      old.inert = true
      old.classList.add('leaving')
      setTimeout(() => old.remove(), 600)
    }
    const panel = document.createElement('div')
    panel.className = 'slide' + (Array.from(g.title).length > 7 ? ' long-title' : '')
    panel.innerHTML = `
    <a href="${route(g.id)}" class="art ${g.banner ? 'panorama' : ''}" aria-label="查看${esc(g.title)}详情"><img src="${asset(g, g.banner || g.cover)}" alt=""></a>
    <div class="intro">
      <div class="pick">${icon('star')}精选推荐</div>
      <h1><a href="${route(g.id)}">${esc(g.title)}</a></h1>
      <div class="subtitle">${esc(g.subtitle)}</div>
      <p>${esc(g.summary || g.description)}</p>
      <div class="actions">${playButton(g)}<a class="btn" href="${route(g.id)}">查看详情</a></div>
    </div>`
    if (g.banner)
      panel
        .querySelector('.art')
        .style.setProperty('--art', 'url("' + panel.querySelector('img').src + '")')
    box.prepend(panel)
  }
  draw()
  if (featured.length < 2) return
  box.insertAdjacentHTML(
    'beforeend',
    `<div class="controls">
    <div class="dots">${featured.map((item, i) => `<button aria-label="推荐游戏 ${i + 1} · ${esc(item.title)}" aria-pressed="${i === slide}"></button>`).join('')}</div>
    <button class="round autoplay"></button>${arrow('left', '上一个推荐')}${arrow('right', '下一个推荐')}</div>`,
  )
  const toggle = $('.autoplay'),
    dots = [...box.querySelectorAll('.dots button')]
  let next,
    hovering = false,
    visible = false
  function schedule() {
    clearTimeout(next)
    if (
      paused ||
      hovering ||
      !visible ||
      document.hidden ||
      (box.matches(':focus-within') && document.activeElement.matches(':focus-visible'))
    )
      return
    next = setTimeout(() => go(slide + 1), 6000)
  }
  function go(i) {
    const index = (i + featured.length) % featured.length
    if (index !== slide) {
      slide = index
      draw()
      dots.forEach((dot, k) => dot.setAttribute('aria-pressed', k === slide))
      const dot = dots[slide],
        row = dot.parentElement
      row.scrollLeft = dot.offsetLeft - row.offsetLeft - (row.clientWidth - dot.offsetWidth) / 2
    }
    schedule()
  }
  function updateToggle() {
    toggle.innerHTML = icon(paused ? 'play' : 'pause')
    toggle.title = paused ? '开启自动轮播' : '暂停自动轮播'
    toggle.setAttribute('aria-label', toggle.title)
    schedule()
  }
  toggle.onclick = () => {
    paused = !paused
    updateToggle()
  }
  updateToggle()
  box.querySelector('.left').onclick = () => go(slide - 1)
  box.querySelector('.right').onclick = () => go(slide + 1)
  dots.forEach((dot, i) => (dot.onclick = () => go(i)))
  box.onpointerenter = (e) => {
    hovering = e.pointerType === 'mouse'
    schedule()
  }
  box.onpointerleave = () => {
    hovering = false
    schedule()
  }
  box.onfocusin = schedule
  box.onfocusout = () => queueMicrotask(schedule)
  box.onkeydown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    go(slide + (e.key === 'ArrowRight' ? 1 : -1))
    if (!box.contains(document.activeElement) || e.target.closest('.slide'))
      dots[slide].focus({ preventScroll: true })
  }
  swipe(box, (delta) => go(slide + delta))
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    schedule()
  })
  observer.observe(box)
  document.addEventListener('visibilitychange', schedule)
  cleanup = () => {
    observer.disconnect()
    clearTimeout(next)
    document.removeEventListener('visibilitychange', schedule)
  }
}
function shelf(category, list) {
  if (!list.length) return ''
  const picks = category === '推荐'
  return `<section class="library ${picks ? 'picks' : 'recent'}">
    <div class="heading"><h2>${picks ? '推荐' : '最新游戏'}</h2>
    <div class="shelf-actions"><a href="${categoryURL(category)}">查看全部 ${icon('right')}</a>
    ${picks ? `<div class="rail-controls" hidden>${arrow('left', '上一组推荐')}${arrow('right', '下一组推荐')}</div>` : ''}</div></div>
    ${cards(list, !picks)}</section>`
}
function setupRail() {
  const row = $('.picks .grid')
  if (!row) return
  const buttons = $('.rail-controls')
  const left = buttons.querySelector('.left'),
    right = buttons.querySelector('.right')
  function update() {
    buttons.hidden = row.scrollWidth <= row.clientWidth + 1
    left.disabled = row.scrollLeft < 1
    right.disabled = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1
  }
  function move(direction) {
    const step =
      row.firstElementChild.getBoundingClientRect().width + parseFloat(getComputedStyle(row).columnGap)
    row.scrollBy({ left: direction * step * Math.max(1, Math.round(row.clientWidth / step)) })
  }
  left.onclick = () => move(-1)
  right.onclick = () => move(1)
  row.onscroll = update
  const observer = new ResizeObserver(update)
  observer.observe(row)
  const stopHero = cleanup
  cleanup = () => {
    observer.disconnect()
    stopHero?.()
  }
}
function catalog(category, query) {
  if (category === '首页' && !query && games.length) {
    main.innerHTML =
      (featured.length ? '<section class="hero" aria-label="精选推荐"></section>' : '') +
      shelf('推荐', recommended) +
      shelf('最新', games.slice(0, 6))
    if (featured.length) hero()
    setupRail()
    return
  }
  const list = query
    ? games.filter((g) =>
        [g.title, g.subtitle, ...g.tags, g.summary]
          .join(' ')
          .toLowerCase()
          .includes(query.toLowerCase()),
      )
    : category === '推荐'
      ? recommended
      : category === '最新'
        ? games
        : games.filter((g) => g.tags.includes(category))
  main.innerHTML = `<section class="library"><div class="heading"><h2>${query ? '搜索结果' : category === '最新' ? '最新游戏' : esc(category)}</h2>
    <small>${list.length} 款游戏</small></div>${cards(list, category === '最新')}</section>`
}
function fold(id, text) {
  return `<div class="fold"><div class="excerpt" id="${id}"><p>${esc(text)}</p></div>
    <button class="more" aria-controls="${id}" aria-expanded="false" hidden><span>展开全文</span>${icon('right')}</button></div>`
}
function setupFolds() {
  const observer = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      const box = target.parentElement,
        button = box.nextElementSibling
      const height = parseFloat(getComputedStyle(target).lineHeight) * 3
      const overflow = contentRect.height > height + 1
      box.style.setProperty('--limit', height + 'px')
      box.style.setProperty('--full', Math.ceil(contentRect.height) + 'px')
      button.hidden = !overflow
      box.classList.toggle('clipped', overflow)
    }
  })
  for (const button of document.querySelectorAll('.more')) {
    const box = button.previousElementSibling
    observer.observe(box.firstElementChild)
    button.onclick = () => {
      box.classList.add('toggled')
      const open = box.classList.toggle('open')
      button.setAttribute('aria-expanded', open)
      button.querySelector('span').textContent = open ? '收起' : '展开全文'
      if (!open && box.getBoundingClientRect().top < 0)
        box.parentElement.previousElementSibling.scrollIntoView({ block: 'start' })
    }
  }
  cleanup = () => observer.disconnect()
}
function detail(g) {
  const shots = [g.cover, ...(g.screenshots || [])].map((file) => asset(g, file))
  main.innerHTML = `<a class="back" href="#/">${icon('back')}返回首页</a>
  <div class="detail">
    <section class="gallery">
      <button class="screen" aria-label="放大截图"><img src="${shots[0]}" alt="${esc(g.title)}截图"><span>${icon('expand')}</span></button>
      ${shots.length > 1 ? `<div class="thumbs">${shots.map((s, i) => `<button aria-label="截图 ${i + 1}" aria-pressed="${!i}"><img src="${s}" alt=""></button>`).join('')}</div>` : ''}
    </section>
    <section class="info">
      <div class="identity"><img src="${asset(g, g.icon || g.cover)}" alt=""><div>
        <h1>${esc(g.title)}</h1><div class="subtitle">${esc(g.subtitle)}</div>
        <div class="tags">${g.tags.map((t) => '<span>' + esc(t) + '</span>').join('')}</div>
      </div></div>
      <h2>游戏介绍</h2>${fold('description', g.description)}
      <div class="actions">${playButton(g)}<button class="btn share">${icon('share')}分享</button></div>
      <div class="resources">
        <div>${icon('link')}游戏链接<button class="copylink">复制链接</button></div>
        ${g.project ? `<div>${icon('folder')}项目文件<small>${esc(g.title)}.zip</small><a href="${asset(g, g.project)}" download="${esc(g.title)}.zip">${icon('download')}下载</a></div>` : ''}
      </div>
    </section>
  </div>
  ${g.prompt ? `<section class="prompt"><div class="heading"><h2>${icon('star')}AI 创作提示词</h2><button>${icon('copy')}复制</button></div>${fold('prompt', g.prompt)}</section>` : ''}`
  setupFolds()
  const thumbs = [...document.querySelectorAll('.thumbs button')]
  let current = 0
  function select(i) {
    current = (i + shots.length) % shots.length
    for (const img of document.querySelectorAll('.screen img, .viewer img')) {
      img.src = shots[current]
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        img.animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: 230 })
    }
    thumbs.forEach((b, k) => b.setAttribute('aria-pressed', k === current))
    const thumb = thumbs[current],
      row = thumb.parentElement
    row.scrollLeft = thumb.offsetLeft - (row.clientWidth - thumb.offsetWidth) / 2
  }
  thumbs.forEach((b, i) => (b.onclick = () => select(i)))
  if (thumbs.length) {
    swipe($('.screen'), (delta) => select(current + delta))
    $('.gallery').onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.preventDefault()
      select(current + (e.key === 'ArrowRight' ? 1 : -1))
      if (e.target.closest('.thumbs')) thumbs[current].focus({ preventScroll: true })
    }
    if (shots.length > 4) {
      $('.screen').insertAdjacentHTML(
        'afterend',
        arrow('left', '上一张截图') + arrow('right', '下一张截图'),
      )
      $('.gallery .left').onclick = () => select(current - 1)
      $('.gallery .right').onclick = () => select(current + 1)
    }
  }
  $('.screen').onclick = () => {
    showDialog(
      `<img src="${shots[current]}" alt="游戏截图">` +
        (shots.length > 1 ? arrow('left', '上一张') + arrow('right', '下一张') : ''),
      'viewer',
    )
    if (shots.length > 1) {
      dialog.querySelector('.left').onclick = () => select(current - 1)
      dialog.querySelector('.right').onclick = () => select(current + 1)
      swipe(dialog, (delta) => select(current + delta))
    }
  }
  dialog.onkeydown = (e) => {
    if (
      thumbs.length &&
      dialog.classList.contains('viewer') &&
      ['ArrowLeft', 'ArrowRight'].includes(e.key)
    )
      select(current + (e.key === 'ArrowRight' ? 1 : -1))
  }
  $('.copylink').onclick = () => copy(g.url || base + play(g))
  if (g.prompt) $('.prompt .heading button').onclick = () => copy(g.prompt)
  $('.share').onclick = async () => {
    const url = base + route(g.id)
    if (navigator.share) {
      try {
        await navigator.share({ title: g.title + ' · 酷玩空间', url })
        return
      } catch (e) {
        if (e.name === 'AbortError') return
      }
    }
    await copy(url)
  }
}
function player(g) {
  main.innerHTML = `<div class="playerbar">
    <a href="${route(g.id)}">${icon('back')}游戏详情</a>
    <strong>${esc(g.title)}</strong><div><a target="_blank" rel="noopener" href="${asset(g, g.entry)}">独立窗口</a><button>${icon('expand')}全屏</button></div></div>
    <iframe sandbox="allow-scripts allow-pointer-lock" allow="fullscreen; autoplay; gamepad" src="${asset(g, g.entry)}" title="${esc(g.title)}"></iframe>`
  const frame = $('iframe')
  frame.onload = () => frame.focus()
  $('.playerbar button').onclick = async () => {
    try {
      await frame.requestFullscreen()
    } catch {
      toast('当前浏览器不支持全屏')
    }
  }
}
function render() {
  cleanup?.()
  cleanup = null
  dialog.close()
  dialog.replaceChildren()
  dialog.className = ''
  dialog.onkeydown = null
  dialog.ontouchstart = dialog.ontouchend = null
  const [, type, raw = ''] = location.hash.split('/')
  let value = ''
  try {
    value = decodeURIComponent(raw)
  } catch {}
  const category = type === 'list' && categories.includes(value) ? value : '首页'
  const query = type === 'search' ? value : ''
  if (search.value !== query) search.value = query
  document
    .querySelectorAll('nav a')
    .forEach((a) => a.classList.toggle('active', !query && a.textContent === category))
  const g = games.find((g) => g.id === value)
  document.body.classList.toggle('playing', !!g?.entry && type === 'play')
  document.title = (g ? g.title + ' · ' : '') + '酷玩空间'
  if (type === 'game' || type === 'play') {
    if (!g) main.innerHTML = '<div class="empty">找不到这款游戏<a href="#/">返回首页</a></div>'
    else if (type === 'play' && g.entry) player(g)
    else detail(g)
  } else catalog(category, query)
  window.scrollTo(0, 0)
}
search.oninput = () => {
  const value = search.value
  history.replaceState(null, '', value ? '#/search/' + encodeURIComponent(value) : '#/')
  render()
}
search.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.isComposing) search.blur()
}
try {
  const res = await fetch('./catalog.json', { cache: 'no-cache' })
  if (!res.ok) throw Error(await res.text())
  games = await res.json()
  featured = games.filter((g) => g.featured).sort((a, b) => a.featured - b.featured)
  recommended = games.filter((g) => g.recommended).sort((a, b) => a.recommended - b.recommended)
  window.addEventListener('hashchange', render)
  render()
} catch (e) {
  main.textContent = '游戏库加载失败，请刷新重试。'
  console.error(e)
}
