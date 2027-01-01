<template>
  <div class="download-page">
    <div class="stars" aria-hidden="true"></div>
    <div class="grid" aria-hidden="true"></div>
    <div class="glow glow-1" aria-hidden="true"></div>
    <div class="glow glow-2" aria-hidden="true"></div>
    <div class="panel">
      <h1 class="page-title">{{ $t('downloadTitle') }}</h1>
      <p class="page-desc">{{ $t('downloadDesc') }}</p>

      <div class="cards">
        <!-- Windows 版 -->
        <section class="client-card">
          <div class="card-head">
            <svg class="client-icon" viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
              <path fill="currentColor" d="M3 5.5 10.5 4.4v7.1H3V5.5zm0 13 7.5 1.1v-7.1H3v6zM11.5 4.2 21 3v8.5h-9.5V4.2zm0 8.3H21V21l-9.5-1.3v-7.2z"/>
            </svg>
            <div class="client-name">{{ $t('windowsVersion') }}</div>
          </div>
          <p class="client-desc">{{ $t('windowsDesc') }}</p>
          <ul class="client-tips">
            <li>{{ $t('windowsReq') }}</li>
            <li>{{ $t('windowsArch') }}</li>
          </ul>
          <a class="dl-btn" href="/downloads/wssbgft-mail-windows.exe" download>
            <svg viewBox="0 0 10 10" width="16" height="16" shape-rendering="crispEdges" aria-hidden="true">
              <path fill="currentColor" d="M4 1h2v3H4zM3 4h4v1H3zM2 5h6v1H2zM1 7h1v2H1zM8 7h1v2H8zM1 9h8v1H1z"/>
            </svg>
            {{ $t('downloadNow') }}
          </a>
          <div class="file-meta">wssbgft-mail-windows.exe</div>
        </section>

        <!-- 手机版 -->
        <section class="client-card">
          <div class="card-head">
            <svg class="client-icon" viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
              <path fill="currentColor" d="M16 1H8L7 2H3v18l1 1h4l1 1h7a2 2 0 0 0 2-2V3a2 2 0 0 0-2-2zm-5.5 1.8c.4 0 .8.3.8.8s-.4.8-.8.8-.8-.4-.8-.8.3-.8.8-.8zM5 4h9v14H5V4zm7.5 15.6a1 1 0 1 1 0-2 1 1 0 0 1 0 2z"/>
            </svg>
            <div class="client-name">{{ $t('mobileVersion') }}</div>
          </div>
          <p class="client-desc">{{ $t('mobileDesc') }}</p>
          <ul class="client-tips">
            <li>{{ $t('androidVer') }}</li>
            <li>{{ $t('androidTip') }}</li>
          </ul>
          <a class="dl-btn" href="/downloads/wssbgft-mail-android.apk" download>
            <svg viewBox="0 0 10 10" width="16" height="16" shape-rendering="crispEdges" aria-hidden="true">
              <path fill="currentColor" d="M4 1h2v3H4zM3 4h4v1H3zM2 5h6v1H2zM1 7h1v2H1zM8 7h1v2H8zM1 9h8v1H1z"/>
            </svg>
            {{ $t('downloadNow') }}
          </a>
          <div class="file-meta">wssbgft-mail-android.apk</div>
        </section>
      </div>

      <button class="back-btn" type="button" @click="goBack">{{ $t('backToMail') }}</button>
    </div>
  </div>
</template>

<script setup>
import {useRouter} from 'vue-router'
import {useUiStore} from '@/store/ui.js'
import {applyTheme} from '@/utils/theme.js'

const router = useRouter()
const uiStore = useUiStore()
applyTheme(uiStore.dark)

function goBack() {
  if (localStorage.getItem('token')) {
    router.push('/inbox')
  } else {
    router.push('/login')
  }
}
</script>

<style scoped lang="scss">
.download-page {
  position: fixed;
  inset: 0;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 24px;
  overflow: auto;
  background: var(--bg-base);
}

/* 星空层：与主站一致的小方点 */
.stars {
  position: absolute;
  inset: 0;
  background-image:
      radial-gradient(1px 1px at 12% 22%, rgba(255,255,255,.5) 50%, transparent 51%),
      radial-gradient(1px 1px at 78% 14%, rgba(255,255,255,.4) 50%, transparent 51%),
      radial-gradient(1px 1px at 34% 74%, rgba(255,255,255,.35) 50%, transparent 51%),
      radial-gradient(1px 1px at 88% 62%, rgba(255,255,255,.4) 50%, transparent 51%),
      radial-gradient(1px 1px at 58% 38%, rgba(255,255,255,.3) 50%, transparent 51%),
      radial-gradient(1px 1px at 6% 58%, rgba(255,255,255,.35) 50%, transparent 51%);
}

/* 像素网格 */
.grid {
  position: absolute;
  inset: 0;
  background-image:
      linear-gradient(rgba(255,255,255,.03) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,.03) 1px, transparent 1px);
  background-size: 28px 28px;
}

.glow {
  position: absolute;
  width: 46vw;
  height: 46vw;
  max-width: 560px;
  max-height: 560px;
  border-radius: 50%;
  filter: blur(90px);
  opacity: .5;
}

.glow-1 {
  top: -12%;
  left: -8%;
  background: var(--glow-1);
}

.glow-2 {
  right: -10%;
  bottom: -14%;
  background: var(--glow-2);
}

.panel {
  position: relative;
  width: 100%;
  max-width: 720px;
  padding: 30px 30px 26px;
  border: 1px solid var(--panel-border, rgba(255,255,255,.12));
  border-radius: 12px;
  background: var(--panel-bg, rgba(8,10,14,.82));
  backdrop-filter: blur(12px);
}

.page-title {
  margin: 0 0 6px;
  font-size: 24px;
  font-weight: bold;
  color: var(--el-color-primary);
}

.page-desc {
  margin: 0 0 20px;
  font-size: 14px;
  color: var(--el-text-color-regular);
}

.cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
}

.client-card {
  display: flex;
  flex-direction: column;
  padding: 18px;
  border: 1px solid var(--el-border-color);
  border-radius: 10px;
  background: rgba(255,255,255,.03);
  transition: border-color .2s;

  &:hover {
    border-color: var(--el-color-primary);
  }
}

.card-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.client-icon {
  flex-shrink: 0;
  color: var(--el-color-primary);
}

.client-name {
  font-size: 17px;
  font-weight: bold;
  color: var(--el-text-color-primary);
}

.client-desc {
  margin: 0 0 10px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-regular);
}

.client-tips {
  margin: 0 0 16px;
  padding-left: 18px;
  font-size: 12px;
  line-height: 1.8;
  color: var(--el-text-color-secondary);
}

.dl-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 42px;
  border-radius: 8px;
  background: var(--el-color-primary);
  color: #fff;
  font-size: 15px;
  font-weight: bold;
  text-decoration: none;
  cursor: pointer;
  transition: background-color .2s;

  &:hover {
    background: var(--el-color-primary-dark-2);
    color: #fff;
  }
}

.file-meta {
  margin-top: 8px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  word-break: break-all;
}

.back-btn {
  display: block;
  width: 100%;
  height: 38px;
  margin-top: 20px;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 14px;
  cursor: pointer;
  transition: border-color .2s, color .2s;

  &:hover {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
  }
}
</style>
