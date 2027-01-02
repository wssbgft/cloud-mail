import axios from "axios";
import { ElMessageBox } from "element-plus";
import {sleep} from '@/utils/time-utils.js'
import router from "@/router";
import i18n from "@/i18n/index.js";
import {useSettingStore} from "@/store/setting.js";
import {beginContentLoad, endContentLoad} from "@/utils/pageEnter.js";

const VIOLATION_MESSAGE = '此账号因邮件发送或云盘上传违规内容被自动封禁';
let violationAlertShown = false;

let http = axios.create({
    baseURL: import.meta.env.VITE_BASE_URL,
    // 全局超时：网络异常（尤其手机网络到 Cloudflare 不稳定）时请求不会永久挂起
    timeout: 20 * 1000
});

// 在途接口请求计数：入口动画要等当前页面首屏请求全部落定、数据渲染出来后再播。
// 这样不论刷新的是收件箱、邮件详情还是联系人/备忘录等任何页面，都不会出现
// 「动画先播在空壳/骨架上，数据回来后动画已被卡掉」。
http.interceptors.request.use(config => {
    config.__pePending = true
    beginContentLoad()
    return config
}, error => Promise.reject(error))

const releaseLoad = config => {
    if (config && config.__pePending) {
        config.__pePending = false
        endContentLoad()
    }
}

http.interceptors.response.use(res => {
    releaseLoad(res.config)
    return res
}, error => {
    releaseLoad(error?.config)
    return Promise.reject(error)
})

http.interceptors.request.use(async config => {
    if (import.meta.env.DEV) await sleep(1500)
    const { lang } = useSettingStore();
    config.headers.Authorization = `${localStorage.getItem('token')}`
    config.headers['accept-language'] = lang
    return config
})

http.interceptors.response.use((res) => {

        return new Promise((resolve, reject) => {

            const noMsg = res.config.noMsg;
            const data = res.data

            if (noMsg) {

                data.code === 200 ? resolve(data.data) : reject(data)

            } else if (data.code === 401) {
                if (data.message === VIOLATION_MESSAGE) {
                    if (!violationAlertShown) {
                        violationAlertShown = true
                        ElMessageBox.alert(VIOLATION_MESSAGE, '账号已封禁', {
                            confirmButtonText: '确定',
                            type: 'warning',
                            closeOnClickModal: false,
                            closeOnPressEscape: false,
                            callback: () => { violationAlertShown = false }
                        }).catch(() => { violationAlertShown = false })
                    }
                } else {
                    ElMessage({
                        message: data.message,
                        type: 'error',
                        plain: true,
                        grouping: true,
                        repeatNum: -4,
                    })
                }
                localStorage.removeItem('token')
                router.replace('/login')
                reject(data)
            } else if (data.code === 403) {
                ElMessage({
                    message: data.message,
                    type: 'warning',
                    plain: true,
                    grouping: true,
                    repeatNum: -4,
                })
                reject(data)

            } else if (data.code === 502) {
                ElMessage({
                    dangerouslyUseHTMLString: true,
                    message: data.message,
                    type: 'error',
                    plain: true,
                    grouping: true,
                    repeatNum: -4,
                })
                reject(data)
            } else if (data.code !== 200) {
                ElMessage({
                    message: data.message,
                    type: 'error',
                    plain: true,
                    grouping: true,
                    repeatNum: -4,
                })
                reject(data)
            }
            resolve(data.data)
        })
    },
    (error) => {

        if (axios.isCancel(error)) return Promise.reject(error)
        if (error.status === 403) {
            if (error.config?.url === '/email/send') {
                return Promise.reject({code: 403, message: error.response?.data?.message || i18n.global.t('noSendPermission')})
            }
            location.reload();
            return;
        }

        const noMsg = error.config.noMsg;

        if (noMsg) {
            return Promise.reject(error)
        } else if (error.message.includes('Network Error')) {
            ElMessage({
                message: i18n.global.t('networkErrorMsg'),
                type: 'error',
                plain: true,
                grouping: true,
                repeatNum: -4,
            })
        } else if (error.code === 'ECONNABORTED') {
            ElMessage({
                message: i18n.global.t('timeoutErrorMsg'),
                type: 'error',
                plain: true,
                grouping: true
            })
        } else if (error.response) {
            ElMessage({
                message: i18n.global.t('serverBusyErrorMsg'),
                type: 'error',
                plain: true,
                grouping: true,
                repeatNum: -4,
            })
        } else {
            ElMessage({
                message: i18n.global.t('reqFailErrorMsg'),
                type: 'error',
                plain: true,
                grouping: true,
                repeatNum: -4,
            })
        }
        return Promise.reject(error)
    })

export default http


