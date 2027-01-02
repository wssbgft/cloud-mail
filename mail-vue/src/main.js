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

// init() 内的 removeLoading() 早于 app.mount()；监听遮罩淡出事件，
// 让页面进入动画编排与界面出现同步（否则首次进入会等固定兜底，动画太晚）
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
}

bootstrap();
