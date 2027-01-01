// 主题切换的公共逻辑：苦力怕绿（默认） / 末影人紫（html.dark）
// 主题色元数据、html class 与 uiStore.dark 三者始终保持一致。

export const THEME_COLORS = {
  // 苦力怕绿
  light: '#05070a',
  // 末影人紫
  dark: '#0a0614',
}

// 应用主题：设置 html class、同步主题色元数据
export function applyTheme(isDark, root = document.documentElement) {

  root.setAttribute('class', isDark ? 'dark' : '')

  const metaTag = document.getElementById('theme-color-meta')
  metaTag?.setAttribute('content', isDark ? THEME_COLORS.dark : THEME_COLORS.light)

}
