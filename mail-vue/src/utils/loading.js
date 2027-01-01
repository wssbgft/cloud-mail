// 首屏 loading 遮罩的统一移除逻辑。
// init（应用挂载前）与 router（首次导航完成）都会调用，这里做幂等处理，避免重复移除或元素已消失时报错。

let removed = false

export function removeLoading() {

    if (removed) {
        return
    }

    const doc = document.getElementById('loading-first')

    if (!doc) {
        return
    }

    removed = true

    if (window.innerWidth < 1025) {
        document.documentElement.style.setProperty('--loading-hide-transition', 'none')
    }

    doc.classList.add('loading-hide')

    setTimeout(() => {
        doc.remove()
    }, 1000)

}
