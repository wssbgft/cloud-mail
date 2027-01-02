/**
 * 页面进入动画编排。
 * 每次进入页面（含首次加载、路由切换）把页面内元素分成两类并逐条播放：
 *   - 文字元素：全部文字，一批批从下方滑出
 *   - 界面元素（非文字）：除左边栏外的全部界面，从右侧飞入
 *
 * 关键约束：两类元素不能互为祖先/后代，否则父级 transform 会带着子元素一起
 * 位移，文字的「从下滑出」会被界面块的「从右飞入」带成斜向飞入。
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
// 安全上限（防止极端页面卡死），实际页数远小于此
const MAX_TEXT = 600
const MAX_UI = 160
// 文字：每 5 条一批，批间 100ms、批内 25ms，最多 14 批；
// 逐条感明显，同时保证「全部文字」在 ~1.6s 内全部起步
const TEXT_START = 120
const TEXT_BATCH = 5
const TEXT_BATCH_STEP = 100
const TEXT_IN_BATCH_STEP = 25
const MAX_TEXT_BATCH = 14
// 界面：整体一起从右飞入，只做轻微错峰，最多 12 档
const UI_STEP = 40
const MAX_UI_DELAY_STEPS = 12

let clearTimer
let lastPlay = 0
let lastPath = ''
let bootObserver
let bootTimer
let freshTimer

// 编排范围覆盖整个布局（含头部、内容区、页面），左边栏内部另作排除
const rootOf = () => document.querySelector('.layout')
  || document.querySelector('.page-view')
  || document.querySelector('#app > *')

function visible(el, st) {
  if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false
  // fixed / sticky 元素做 transform 会改变定位基准，跳过以免破坏布局
  if (st.position === 'fixed' || st.position === 'sticky') return false
  const r = el.getBoundingClientRect()
  return r.width >= 2 && r.height >= 2
}

/** 元素祖先链上已选入某集合的数量（只向上看 6 层，避免 O(n²)） */
function ancestorCount(el, set, root) {
  let n = 0
  let p = el.parentElement
  let d = 0
  while (p && p !== root && d < 6) {
    if (set.has(p)) n++
    p = p.parentElement
    d++
  }
  return n
}

function textDelay(i) {
  return TEXT_START
    + Math.min(Math.floor(i / TEXT_BATCH), MAX_TEXT_BATCH) * TEXT_BATCH_STEP
    + (i % TEXT_BATCH) * TEXT_IN_BATCH_STEP
}

let runId = 0

// ---- 首屏内容加载闸门 ----
// 收件箱列表等数据是异步拉的：若不等数据渲染进 DOM 就编排，动画会先播在骨架/壳子上，
// 列表回来时动画已结束（或被替换掉），用户看到的就是「刚进去文字动画被卡掉」。
// 内容组件开始拉取首屏数据时 beginContentLoad()，渲染完成时 endContentLoad()；
// 编排在闸门关闭期间一律不启动，等闸门打开再播。
let pendingLoads = 0
const idleWaiters = new Set()

export function beginContentLoad() {
  pendingLoads++
}

export function endContentLoad() {
  pendingLoads = Math.max(0, pendingLoads - 1)
  if (pendingLoads !== 0) return
  const waiters = [...idleWaiters]
  idleWaiters.clear()
  waiters.forEach(fn => fn())
}

function clear() {
  runId++
  document.querySelectorAll('.pe-text,.pe-ui').forEach(el => {
    el.classList.remove('pe-text', 'pe-ui')
    el.style.removeProperty('--pe-delay')
    el.style.removeProperty('--pe-x')
  })
  document.body.classList.remove('pe-active')
}

export function playPageEnter() {
  const root = rootOf() || document.getElementById('app')
  // 页面内容还没渲染出来时绝不「空播」：否则节流状态与 pe-active 被置位、
  // clearTimer 启动，等真正内容出现后反而不会再编排（首次进入没动画的根因）
  if (!root || textLen(root) < 12) return

  // 同一路径短时间内重复调用会重播闪烁；换页时不受此限制
  const now = Date.now()
  const path = location.pathname
  if (now - lastPlay < 400 && lastPath === path) return
  lastPlay = now
  lastPath = path

  clear()
  clearTimeout(clearTimer)

  // 首次编排时同步放一道主题色扫光，给出明确的「刚进入」视觉信号；
  // 只做一次，不干扰后续切页由 main/index.vue 管理的 page-switching
  if (!sweptOnce) {
    sweptOnce = true
    document.body.classList.add('page-switching')
    setTimeout(() => document.body.classList.remove('page-switching'), 900)
  }

  document.body.classList.add('pe-active')

  const texts = []
  const uis = []
  const textSet = new Set()
  const uiSet = new Set()

  for (const el of root.querySelectorAll('*')) {
    if (!(el instanceof HTMLElement)) continue
    const tag = el.tagName.toLowerCase()
    if (SKIP_TAGS.has(tag)) continue

    // 每个元素只解析一次样式，避免大量 getComputedStyle 造成切页瞬间的长任务
    const cs = getComputedStyle(el)
    if (!visible(el, cs)) continue
    if (cs.display === 'inline') continue // inline 元素 transform 无效
    const ownText = (el.textContent || '').trim()
    const leafText = el.children.length === 0 && ownText.length > 0
    const tagText = TEXT_TAGS.has(tag) && el.children.length <= 2
      && ownText.length > 0 && ownText.length <= 40
    const isText = leafText || tagText

    if (isText) {
      // 文字之间不嵌套、文字不在界面块内，避免 transform 叠加把方向带偏
      if (texts.length >= MAX_TEXT) continue
      if (ancestorCount(el, textSet, root) > 0 || ancestorCount(el, uiSet, root) > 0) continue
      texts.push(el)
      textSet.add(el)
    } else if (ownText.length === 0 && uis.length < MAX_UI) {
      // 左边栏及其后代不参与界面飞入（左边栏保持静止）
      if (el.closest('aside, .aside, .el-aside')) continue
      // 不含已选文字块；界面块最多嵌套 3 层，避免位移叠加过远
      const depth = ancestorCount(el, uiSet, root)
      if (ancestorCount(el, textSet, root) > 0 || depth >= 3) continue
      uis.push({ el, depth })
      uiSet.add(el)
    }
  }

  // 写入 class / 内联变量：元素多时分帧切片，避免一次长任务阻塞主线程
  const id = ++runId
  const jobs = []
  // 文字先写入：分帧切片时第一帧就是文字，保证「一开始进入」文字先滑出
  texts.forEach((el, i) => jobs.push(() => {
    el.classList.add('pe-text')
    el.style.setProperty('--pe-delay', `${textDelay(i)}ms`)
  }))
  uis.forEach(({ el, depth }, i) => jobs.push(() => {
    el.classList.add('pe-ui')
    el.style.setProperty('--pe-delay', `${Math.min(i, MAX_UI_DELAY_STEPS) * UI_STEP}ms`)
    // 外层 220px，逐层递减，叠加后总位移可控且层次分明
    el.style.setProperty('--pe-x', `${[220, 100, 55][depth] || 220}px`)
  }))
  const write = k => {
    if (id !== runId) return // 期间已切页 / 被 clear，停止写入
    const end = Math.min(k + 60, jobs.length)
    for (; k < end; k++) jobs[k]()
    if (k < jobs.length) setTimeout(() => write(k), 0)
  }
  write(0)

  const lastText = texts.length ? textDelay(texts.length - 1) : 0
  const lastUi = uis.length ? Math.min(uis.length - 1, MAX_UI_DELAY_STEPS) * UI_STEP : 0
  clearTimer = setTimeout(clear, Math.max(lastText, lastUi) + 1000)
}

/**
 * 内容是否真正渲染出来了。
 * 用整体文本长度，不依赖 DOM 扫描顺序/元素上限：真实页面（已登录、有邮件数据）
 * 元素上千，前几百个常是布局骨架，若用「前 240 个元素里凑够 N 个文字叶子」
 * 判就绪会误判成未就绪，导致首次进入永远不编排 → 刚进去没动画。
 */
function textLen(root) {
  return root ? (root.textContent || '').trim().length : 0
}

/** 编排启动后，异步数据才到达的新文字/新界面块也补上入场（不重播已有元素、不闪烁） */
function watchNewNodes(root) {
  bootObserver?.disconnect()
  clearTimeout(bootTimer)
  clearTimeout(freshTimer)
  const seen = new WeakSet()
  const pending = new Set()

  // 只检查 MutationRecord 里新增的节点及其子树，不再每次全量扫描 .layout，
  // 避免切页时 DOM 频繁变化引发反复全量遍历（卡顿主因之一）。
  bootObserver = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'childList') {
        for (const n of r.addedNodes) if (n.nodeType === 1) pending.add(n)
      } else if (r.type === 'characterData' && r.target.parentElement) {
        pending.add(r.target.parentElement)
      }
    }
    if (!pending.size) return
    clearTimeout(freshTimer)
    freshTimer = setTimeout(() => {
      const freshText = []
      const freshUI = []
      const check = el => {
        if (seen.has(el) || !(el instanceof HTMLElement)) return
        seen.add(el)
        const cs = getComputedStyle(el)
        if (cs.display === 'inline' || !visible(el, cs)) return
        if (el.closest('.pe-text,.pe-ui')) return
        const ownText = (el.textContent || '').trim()
        if (el.children.length === 0 && ownText) {
          if (freshText.length < MAX_TEXT) freshText.push(el)
        } else if (ownText.length === 0 && !el.closest('aside, .aside, .el-aside')) {
          // 数据到达后 Vue 重建的界面块也要从右飞入，否则首屏「界面直接冒出来」
          if (freshUI.length < MAX_UI) freshUI.push(el)
        }
      }
      for (const node of pending) {
        check(node)
        if (node.querySelectorAll) {
          for (const child of node.querySelectorAll('*')) check(child)
        }
      }
      pending.clear()
      if (!freshText.length && !freshUI.length) return
      freshText.forEach((el, i) => {
        el.classList.add('pe-text')
        el.style.setProperty('--pe-delay', `${textDelay(i)}ms`)
      })
      // 界面块不能包住刚补播的文字，否则父级 transform 会把文字一起横向拖走
      freshUI.filter(el => !el.querySelector('.pe-text')).forEach((el, i) => {
        el.classList.add('pe-ui')
        el.style.setProperty('--pe-delay', `${Math.min(i, MAX_UI_DELAY_STEPS) * UI_STEP}ms`)
        el.style.setProperty('--pe-x', '100px')
      })
      document.body.classList.add('pe-active')
      clearTimeout(clearTimer)
      const lastText = freshText.length ? textDelay(freshText.length - 1) : 0
      clearTimer = setTimeout(clear, Math.max(lastText, freshUI.length * UI_STEP) + 900)
    }, 150)
  })
  bootObserver.observe(root, { childList: true, subtree: true, characterData: true })
  bootTimer = setTimeout(() => { bootObserver?.disconnect(); pending.clear() }, 4000)
}

let readyObserver
let idleTimer
let verifyTimer
let fallbackTimer
let sweptOnce = false

/**
 * 等页面内容真正渲染后再编排。
 * 等待条件：
 *   1) 布局骨架出现且文本足够（MutationObserver，不靠固定短超时）
 *   2) 页面首屏接口请求全部落定（axios 拦截器 / email-scroll 显式闸门）
 * 条件满足后再延迟一小会儿复核请求计数，确认没有「刚刚发出还没登记」的请求，
 * 才真正开播，保证「先加载好页面内容，再飞入」。
 */
export function playPageEnterWhenReady() {
  readyObserver?.disconnect()
  clearTimeout(idleTimer)
  clearTimeout(verifyTimer)
  clearTimeout(fallbackTimer)
  idleWaiters.clear()
  let done = false

  const stop = () => {
    done = true
    readyObserver?.disconnect()
    clearTimeout(idleTimer)
    clearTimeout(verifyTimer)
    clearTimeout(fallbackTimer)
    idleWaiters.clear()
  }

  const start = () => {
    if (done) return
    stop()
    playPageEnter()
    const r = rootOf()
    if (r) watchNewNodes(r)
  }

  // 请求登记是异步的（axios 请求拦截器走 Promise 链，晚于同一帧的 DOM 变化回调），
  // 所以条件表面满足后要等一小会儿复核，避免刚好漏掉 onMounted 里刚发出的首屏请求。
  const armVerify = () => {
    if (done || verifyTimer) return
    verifyTimer = setTimeout(() => {
      verifyTimer = null
      if (done) return
      const root = rootOf()
      if (!root || textLen(root) < 20) return
      if (pendingLoads > 0) {
        idleWaiters.add(onIdle)
        return
      }
      start()
    }, 40)
  }

  const onIdle = () => {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => {
      if (done) return
      if (pendingLoads > 0) {
        // 链式请求（先 A 后 B）会再次占用：继续等下一轮空闲
        idleWaiters.add(onIdle)
        return
      }
      armVerify()
    }, 60)
  }

  const attempt = () => {
    if (done) return false
    const root = rootOf()
    if (!root || textLen(root) < 20) return false
    // 数据还在加载：继续等，绝不先给骨架/壳子播动画
    if (pendingLoads > 0) return false
    armVerify()
    return true
  }

  readyObserver = new MutationObserver(attempt)
  // 也监听 characterData：Vue 可能先建好空骨架、再填充文本，
  // 只观察 childList 会漏掉这种情形，导致编排一直等到兜底才播
  readyObserver.observe(document.body || document.documentElement,
    { childList: true, subtree: true, characterData: true })

  if (pendingLoads > 0) idleWaiters.add(onIdle)

  // 兜底：请求异常悬挂时也不能让页面永远没有动画；累计等待过久后强制放行
  let waited = 0
  const fallback = () => {
    if (done) return
    if (pendingLoads > 0) {
      waited += 1500
      if (waited >= 15000) {
        pendingLoads = 0
        idleWaiters.clear()
        armVerify()
        return
      }
    }
    fallbackTimer = setTimeout(fallback, 1500)
  }
  fallbackTimer = setTimeout(fallback, 5000)

  attempt()
}
