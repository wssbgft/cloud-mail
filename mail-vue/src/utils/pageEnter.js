/**
 * 页面进入动画编排。
 * 每次进入页面（含首次加载、路由切换）把页面内元素分成两类并逐条播放：
 *   - 文字元素：一条条从下方滑出
 *   - 界面元素（非文字）：从右侧飞出
 *
 * 关键约束：两类元素不能互为祖先/后代，否则父级 transform 会带着子元素一起
 * 位移，文字的「从下滑出」会被界面块的「从右飞出」带成斜向飞入。
 * 因此界面块只取不含可见文字的装饰/布局容器，文字只取文本叶子且不嵌套。
 *
 * 用 class + CSS 变量 --pe-delay 控制，不改动 DOM 结构，不影响 keep-alive 缓存。
 */
const TEXT_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'a', 'li', 'label',
  'strong', 'em', 'small', 'td', 'th', 'button', 'blockquote', 'code', 'pre'
])
const SKIP_TAGS = new Set([
  'svg', 'path', 'script', 'style', 'br', 'hr', 'img', 'canvas',
  'input', 'textarea', 'select', 'option', 'video', 'audio'
])
const MAX_TEXT = 26
const MAX_UI = 24
const TEXT_STEP = 60
const UI_STEP = 70
const TEXT_START = 120

let clearTimer
let lastPlay = 0
let lastPath = ''

function visible(el) {
  const st = getComputedStyle(el)
  if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false
  // fixed / sticky 元素做 transform 会改变定位基准，跳过以免破坏布局
  if (st.position === 'fixed' || st.position === 'sticky') return false
  const r = el.getBoundingClientRect()
  return r.width >= 2 && r.height >= 2
}

function clear() {
  document.querySelectorAll('.pe-text,.pe-ui').forEach(el => {
    el.classList.remove('pe-text', 'pe-ui')
    el.style.removeProperty('--pe-delay')
  })
  document.body.classList.remove('pe-active')
}

export function playPageEnter() {
  // 同一路径短时间内重复调用会重播闪烁；换页时不受此限制
  const now = Date.now()
  const path = location.pathname
  if (now - lastPlay < 400 && lastPath === path) return
  lastPlay = now
  lastPath = path

  clear()
  clearTimeout(clearTimer)

  const root = document.querySelector('.page-view')
    || document.querySelector('#app > *')
    || document.getElementById('app')
  if (!root) return

  document.body.classList.add('pe-active')

  const texts = []
  const uis = []
  const textAncestors = []

  for (const el of root.querySelectorAll('*')) {
    if (!(el instanceof HTMLElement)) continue
    const tag = el.tagName.toLowerCase()
    if (SKIP_TAGS.has(tag) || !visible(el)) continue

    const cs = getComputedStyle(el)
    const ownText = (el.textContent || '').trim()
    const leafText = el.children.length === 0 && ownText.length > 0
    // 文字标签里带少量子节点的也算一条文字（如 label 内包一个 span）
    const tagText = TEXT_TAGS.has(tag) && el.children.length <= 2
      && ownText.length > 0 && ownText.length <= 40
    const isText = (leafText || tagText) && cs.display !== 'inline'

    if (isText) {
      // 已选文字元素的后代不再参与，避免嵌套 transform 叠加成双倍位移
      if (textAncestors.some(a => a.contains(el))) continue
      // 界面块不含文字，理论上不会成为文字的祖先；此处再兜底一次
      if (uis.some(u => u.contains(el))) continue
      if (texts.length < MAX_TEXT) { texts.push(el); textAncestors.push(el) }
    } else if (ownText.length <= 2 && uis.length < MAX_UI
      && !textAncestors.some(a => a.contains(el))) {
      // 只让不含可见文字、且不属于已选文字块的界面元素从右飞入
      uis.push(el)
    }
    if (texts.length >= MAX_TEXT && uis.length >= MAX_UI) break
  }

  uis.forEach((el, i) => {
    el.classList.add('pe-ui')
    el.style.setProperty('--pe-delay', `${i * UI_STEP}ms`)
  })
  texts.forEach((el, i) => {
    el.classList.add('pe-text')
    el.style.setProperty('--pe-delay', `${TEXT_START + i * TEXT_STEP}ms`)
  })

  clearTimer = setTimeout(clear, TEXT_START + Math.max(texts.length, 1) * TEXT_STEP + 1000)
}

let bootObserver
let bootTimer
let freshTimer

const rootOf = () => document.querySelector('.page-view') || document.querySelector('#app > *')

/** 统计页面里可直接编排的文字叶子数，判断内容是否真的渲染出来了 */
function countTextLeaves(root) {
  let n = 0
  let scanned = 0
  for (const el of root.querySelectorAll('*')) {
    if (++scanned > 240) break
    if (!(el instanceof HTMLElement) || el.children.length) continue
    if (!(el.textContent || '').trim()) continue
    if (getComputedStyle(el).display === 'inline') continue
    if (++n >= 5) break
  }
  return n
}

/** 编排启动后，异步数据才到达的新文字也逐条补上滑入（不重播已有元素、不闪烁） */
function watchNewText(root) {
  bootObserver?.disconnect()
  clearTimeout(bootTimer)
  clearTimeout(freshTimer)
  const seen = new WeakSet()
  root.querySelectorAll('*').forEach(e => seen.add(e))
  bootObserver = new MutationObserver(() => {
    clearTimeout(freshTimer)
    freshTimer = setTimeout(() => {
      const fresh = []
      for (const el of root.querySelectorAll('*')) {
        if (seen.has(el)) continue
        seen.add(el)
        if (!(el instanceof HTMLElement) || el.children.length) continue
        if (!(el.textContent || '').trim()) continue
        if (getComputedStyle(el).display === 'inline' || !visible(el)) continue
        if (el.closest('.pe-text,.pe-ui')) continue
        if (fresh.length < MAX_TEXT) fresh.push(el)
      }
      if (!fresh.length) return
      fresh.forEach((el, i) => {
        el.classList.add('pe-text')
        el.style.setProperty('--pe-delay', `${i * TEXT_STEP}ms`)
      })
      document.body.classList.add('pe-active')
      clearTimeout(clearTimer)
      clearTimer = setTimeout(clear, 1300)
    }, 100)
  })
  bootObserver.observe(root, { childList: true, subtree: true, characterData: true })
  bootTimer = setTimeout(() => bootObserver?.disconnect(), 3000)
}

/** 等页面文字真正渲染后再编排，避免首次进入只排到空壳元素 */
export function playPageEnterWhenReady() {
  const started = Date.now()
  const tick = () => {
    const root = rootOf()
    const ready = root && countTextLeaves(root) >= 5
    if (ready || Date.now() - started > 900) {
      // 不用 requestAnimationFrame：后台/无头标签页里 rAF 可能被暂停，导致编排永不启动
      setTimeout(() => {
        playPageEnter()
        const r = rootOf()
        if (r) watchNewText(r)
      }, 16)
      return
    }
    setTimeout(tick, 60)
  }
  tick()
}
