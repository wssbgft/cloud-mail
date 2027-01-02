/**
 * 页面进入动画编排。
 * 每次进入页面（含首次加载、路由切换）把页面内元素分成两类并逐条播放：
 *   - 文字元素：一条条从下方滑出
 *   - 界面元素（非文字）：从右侧飞出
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
const MAX_UI = 18
const TEXT_STEP = 60
const UI_STEP = 90
const TEXT_START = 120

let clearTimer
let lastPlay = 0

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
  // 首屏可能出现重复导航，短时间内重复调用会导致动画重播闪烁
  const now = Date.now()
  if (now - lastPlay < 400) return
  lastPlay = now

  clear()
  clearTimeout(clearTimer)

  const root = document.querySelector('.page-view')
    || document.querySelector('#app > *')
    || document.getElementById('app')
  if (!root) return

  document.body.classList.add('pe-active')

  const texts = []
  const uis = []
  for (const el of root.querySelectorAll('*')) {
    if (!(el instanceof HTMLElement)) continue
    const tag = el.tagName.toLowerCase()
    if (SKIP_TAGS.has(tag) || !visible(el)) continue

    const leafText = el.children.length === 0 && el.textContent.trim().length > 0
    // 文字类以文本标签 / 纯文本叶子为准；容器即使含直接文本也算「界面」，
    // 否则大量卡片、面板会被误判成文字，界面从右飞出的元素太少。
    const isText = leafText || (TEXT_TAGS.has(tag) && el.children.length <= 2)

    if (isText) {
      if (texts.length < MAX_TEXT) texts.push(el)
    } else {
      // 取靠近根的三层界面块，避免深层嵌套 transform 叠加导致元素飞得过远
      const p = el.parentElement
      const near = p === root || p?.parentElement === root || p?.parentElement?.parentElement === root
      if (near && uis.length < MAX_UI) uis.push(el)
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

  clearTimer = setTimeout(clear, TEXT_START + Math.max(texts.length, 1) * TEXT_STEP + 900)
}

/** 首次加载：不等路由导航确认，页面根一出现就播放编排，避免「刚进去没动画」 */
export function playPageEnterWhenReady() {
  let tries = 0
  const tick = () => {
    const root = document.querySelector('.page-view') || document.querySelector('#app > *')
    if (root && root.children.length > 0) {
      playPageEnter()
      return
    }
    if (++tries < 60) setTimeout(tick, 50)
  }
  tick()
}
