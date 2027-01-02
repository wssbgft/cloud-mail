import {useAccountStore} from '@/store/account.js'
import {useEmailStore} from '@/store/email.js'
import {createApp, watch} from 'vue';
import App from './App.vue';
import router from './router';
import { init } from '@/init/init.js';
import { createPinia } from 'pinia';
import piniaPersistedState from 'pinia-plugin-persistedstate';
import 'element-plus/theme-chalk/dark/css-vars.css';
import 'nprogress/nprogress.css';
import './style.css';
import perm from "@/perm/perm.js";
import { removeLoading } from '@/utils/loading.js';
import { playPageEnterWhenReady } from '@/utils/pageEnter.js';
const pinia = createPinia().use(piniaPersistedState)
import i18n from "@/i18n/index.js";
const app = createApp(App).use(pinia)
watch(() => useAccountStore().currentAccountId, () => useEmailStore().clearDetails(), {flush: 'sync'})
app.use(router).use(i18n).directive('perm',perm)
app.config.devtools = true;

// init() 内的应用就绪通知早于 app.mount()；尽早启动页面进入动画编排的
// DOM 就绪等待，保证界面一出现就播放（首屏加载遮罩已移除）
window.addEventListener('app-loading-hide', () => playPageEnterWhenReady())

// 不使用顶层 await（Chromium 89+ 才支持，旧手机 WebView 会解析失败卡在加载页）
async function bootstrap() {
    // 初始化失败时也要保证应用挂载，避免整页停在 loading 遮罩上
    try {
        await init();
    } catch (error) {
        console.error('初始化失败：', error);
        removeLoading();
    }
    app.mount('#app');
    window.__APP_BOOTED__ = true;
    // 首次进入页面即播放「文字逐条从下滑出、界面从右飞出」编排
    playPageEnterWhenReady();
    // 空闲时预取 TinyMCE 脚本（只缓存不执行），首次打开写信时无需等待下载
    const prefetchEditor = () => {
        if (document.querySelector('link[data-prefetch="tinymce"]')) return;
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.as = 'script';
        link.dataset.prefetch = 'tinymce';
        link.href = '/tinymce/tinymce.min.js';
        document.head.appendChild(link);
    };
    if ('requestIdleCallback' in window) {
        requestIdleCallback(prefetchEditor, {timeout: 4000});
    } else {
        setTimeout(prefetchEditor, 3000);
    }
}

bootstrap();
