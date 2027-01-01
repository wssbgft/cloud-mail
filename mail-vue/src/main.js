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
const pinia = createPinia().use(piniaPersistedState)
import i18n from "@/i18n/index.js";
const app = createApp(App).use(pinia)
// 初始化失败时也要保证应用挂载，避免整页停在 loading 遮罩上
await init().catch(error => {
    console.error('初始化失败：', error);
    removeLoading();
})
watch(() => useAccountStore().currentAccountId, () => useEmailStore().clearDetails(), {flush: 'sync'})
app.use(router).use(i18n).directive('perm',perm)
app.config.devtools = true;

app.mount('#app');
