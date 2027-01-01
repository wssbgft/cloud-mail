import {useUserStore} from "@/store/user.js";
import {useSettingStore} from "@/store/setting.js";
import {useAccountStore} from "@/store/account.js";
import {useEmailStore} from '@/store/email.js'
import {loginUserInfo} from "@/request/my.js";
import {permsToRouter} from "@/perm/perm.js";
import router from "@/router";
import {websiteConfig} from "@/request/setting.js";
import i18n from "@/i18n/index.js";
import {removeLoading} from "@/utils/loading.js";

export async function init() {
    document.title = '\u200B'

    const settingStore = useSettingStore();

    const token = localStorage.getItem('token');
    if (!settingStore.lang) {
        let lang = navigator.language.split('-')[0]
        lang = lang === 'zh' ? lang : 'en'
        settingStore.lang = lang
    }

    i18n.global.locale.value = settingStore.lang

    const isSharePage = window.location.pathname.startsWith('/share/');
    let setting = null;

    // 配置接口失败/超时时降级为默认配置，保证应用仍能挂载并展示登录页，而不是白屏
    const loadSetting = () => websiteConfig({ timeout: 6 * 1000, noMsg: true }).catch(error => {
        console.error('获取站点配置失败：', error);
        return {
            domainList: [],
            title: document.title === '\u200B' ? 'Cloud Mail' : document.title,
            background: '',
            loginDomain: 0,
        };
    });

    if (token && !isSharePage) {
        const [s] = await Promise.all([
            loadSetting(),
            initUser().catch(error => console.error(error))
        ]);
        setting = s;
    } else if (token && isSharePage) {
        const userPromise = loginUserInfo({ noMsg: true, timeout: 6 * 1000 }).catch(e => {
            console.error(e);
            localStorage.removeItem('token');
            return null;
        });
        const [s, user] = await Promise.all([loadSetting(), userPromise]);
        setting = s;
        if (user) {
            const accountStore = useAccountStore();
            const userStore = useUserStore();
            accountStore.currentAccountId = user.account.accountId;
            accountStore.currentAccount = user.account;
            userStore.user = user;
            permsToRouter(user.permKeys).forEach(routerData => {
                router.addRoute('layout', routerData);
            });
        }
    } else {
        setting = await loadSetting();
    }

    settingStore.settings = { ...settingStore.settings, ...setting };
    settingStore.domainList = setting.domainList || [];
    document.title = setting.title || document.title;

    removeLoading();
}

export async function initUser() {
    const emailStore = useEmailStore()
    const accountStore = useAccountStore()
    emailStore.folders = []
    emailStore.foldersLoaded = false
    const [user] = await Promise.all([
        loginUserInfo({ timeout: 15 * 1000 }),
        emailStore.loadFolders().catch(error => console.error(error))
    ])
    accountStore.currentAccountId = user.account.accountId
    accountStore.currentAccount = user.account
    useUserStore().user = user
    for (const route of permsToRouter(user.permKeys)) {
        router.addRoute('layout', route)
    }
}
