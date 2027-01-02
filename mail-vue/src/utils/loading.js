// 首屏加载遮罩（蓝信封 + 进度条）已移除。
// 这里保留一个幂等的「应用就绪」通知：main.js 监听 app-loading-hide
// 来启动页面进入动画编排，init 与 router 的 removeLoading() 调用保持不变。

let notified = false

export function removeLoading() {

    if (notified) {
        return
    }

    notified = true

    try {
        window.dispatchEvent(new Event('app-loading-hide'))
    } catch (e) {
        // 忽略：事件派发失败不影响应用启动
    }

}
