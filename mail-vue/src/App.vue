<template>
  <el-config-provider :locale="settingStore.lang === 'zh' ? zhCn : null">
    <!-- 顶层整页切换（登录 / 主界面 / 下载页 / 分享页）淡出淡入；
         不设 key，保证 layout 内部子路由切换时不会重建整个布局 -->
    <router-view v-slot="{ Component }">
      <transition name="page" mode="out-in" appear>
        <component :is="Component" />
      </transition>
    </router-view>
  </el-config-provider>
</template>
<script setup>
import { useI18n } from "vue-i18n";
import { watch } from "vue";
import {useSettingStore} from "@/store/setting.js";
const settingStore = useSettingStore()
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import('@/icons/index.js')
const { locale } = useI18n()
locale.value = settingStore.lang
watch(() => settingStore.lang, () => locale.value = settingStore.lang)
</script>
