<template>
  <div class="share-page">
    <div class="share-topbar">
      <div class="brand" @click="goHome">
        <Icon icon="mdi:email-outline" width="20" height="20" />
        <span>{{ siteTitle }}</span>
      </div>
      <a class="home-link" href="/">{{ $t('backToHome') }}</a>
    </div>

    <div class="share-card">
      <div class="card-tag">
        <Icon icon="iconoir:share-ios" width="15" height="15" style="margin-right: 6px" />
        {{ $t('shareFileTitle') }}
      </div>

      <div v-if="loading" class="state-box" v-loading="loading" style="min-height: 220px">
      </div>

      <div v-else-if="errorMsg" class="state-box">
        <div class="error-icon">
          <Icon icon="ep:document" width="46" height="46" />
        </div>
        <div class="error-text">{{ $t('shareNotFoundTip') }}</div>
        <div class="error-sub">{{ errorMsg }}</div>
      </div>

      <template v-else-if="info">
        <div class="file-hero">
          <img
              v-if="isImage && !imgError"
              :src="previewUrl"
              :alt="info.name"
              class="file-preview"
              @error="imgError = true"
          />
          <div v-else class="file-icon-wrap">
            <Icon :icon="isImage ? 'mc:picture' : 'ep:document'" width="56" height="56" />
          </div>
        </div>

        <h1 class="file-title">{{ info.name }}</h1>

        <div class="meta-grid">
          <div class="meta-item">
            <span class="meta-label">{{ $t('fileSize') }}</span>
            <span class="meta-value">{{ formatSize(info.size) }}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label">{{ $t('uploadTime') }}</span>
            <span class="meta-value">{{ formatTime(info.createTime) }}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label">{{ $t('downloadCountLabel') }}</span>
            <span class="meta-value">{{ info.downloadCount || 0 }}</span>
          </div>
        </div>

        <el-button type="primary" size="large" class="download-btn" @click="doDownload">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" style="margin-right: 8px">
            <path d="M11 3h2v10h4l-5 5-5-5h4V3zM5 19h14v2H5v-2z"/>
          </svg>
          {{ $t('downloadFile') }}
        </el-button>

        <div class="sub-actions">
          <el-button link type="primary" @click="copyShareLink">{{ $t('copyLink') }}</el-button>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { Icon } from '@iconify/vue';
import { ElMessage } from 'element-plus';
import dayjs from 'dayjs';
import { useSettingStore } from '@/store/setting.js';
import { driveShareInfo, driveShareDownloadUrl } from '@/request/drive.js';

const route = useRoute();
const { t } = useI18n();
const settingStore = useSettingStore();

const code = String(route.params.code || '');
const info = ref(null);
const loading = ref(true);
const errorMsg = ref('');
const imgError = ref(false);

const siteTitle = computed(() => settingStore.settings?.title || 'Cloud Mail');
const isImage = computed(() => (info.value?.mimeType || '').startsWith('image/'));
const previewUrl = computed(() => driveShareDownloadUrl(code, true));

function formatSize(bytes) {
  const size = Number(bytes || 0);
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(2) + ' MB';
  return (size / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

function formatTime(time) {
  if (!time) return '-';
  const d = dayjs(time.includes('Z') ? time : time + 'Z');
  return d.isValid() ? d.format('YYYY-MM-DD HH:mm') : time;
}

async function loadInfo() {
  loading.value = true;
  errorMsg.value = '';
  try {
    info.value = await driveShareInfo(code);
    document.title = `${info.value.name} - ${siteTitle.value}`;
  } catch (e) {
    errorMsg.value = e?.message || '';
  } finally {
    loading.value = false;
  }
}

function doDownload() {
  const a = document.createElement('a');
  a.href = driveShareDownloadUrl(code, false);
  a.download = info.value?.name || 'file';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (info.value) {
    setTimeout(() => {
      info.value.downloadCount = (info.value.downloadCount || 0) + 1;
    }, 800);
  }
}

async function copyShareLink() {
  const url = window.location.href;
  try {
    await navigator.clipboard.writeText(url);
    ElMessage({ message: t('linkCopied'), type: 'success', plain: true });
  } catch (e) {
    ElMessage.info(url);
  }
}

function goHome() {
  window.location.href = '/';
}

onMounted(loadInfo);
</script>

<style lang="scss" scoped>
.share-page {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 18px 40px;
  box-sizing: border-box;
  position: relative;
  z-index: 1;
}

.share-topbar {
  position: fixed;
  top: 18px;
  left: 22px;
  right: 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  z-index: 2;

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 14px;
    border-radius: 8px;
    font-weight: bold;
    font-size: 15px;
    color: var(--on-accent);
    background: linear-gradient(135deg, var(--pill-a), var(--pill-b));
    box-shadow: 0 0 14px rgba(var(--creeper-rgb), .3);
    cursor: pointer;
  }

  .home-link {
    color: var(--el-text-color-regular);
    text-decoration: none;
    font-size: 14px;
    padding: 8px 14px;
    border-radius: 8px;
    border: 1px solid var(--light-border);
    background: var(--base-fill);
  }
}

.share-card {
  width: 100%;
  max-width: 520px;
  padding: 32px 34px 28px;
  border-radius: 16px;
  background: var(--glass);
  border: 1px solid var(--line);
  backdrop-filter: blur(14px) saturate(125%);
  -webkit-backdrop-filter: blur(14px) saturate(125%);
  box-shadow: 0 18px 50px rgba(0, 0, 0, .38), 0 0 32px rgba(var(--creeper-rgb), .12);
  box-sizing: border-box;
}

.card-tag {
  display: inline-flex;
  align-items: center;
  font-size: 13px;
  font-weight: bold;
  color: var(--lime);
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(var(--lime-rgb), .1);
  border: 1px solid rgba(var(--lime-rgb), .25);
  margin-bottom: 22px;
}

.file-hero {
  display: flex;
  justify-content: center;
  margin-bottom: 20px;

  .file-icon-wrap {
    width: 108px;
    height: 108px;
    border-radius: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--el-color-primary);
    background: rgba(var(--creeper-rgb), .1);
    border: 1px solid var(--line);
    box-shadow: 0 0 24px rgba(var(--creeper-rgb), .18);
  }

  .file-preview {
    max-height: 260px;
    max-width: 100%;
    border-radius: 10px;
    border: 1px solid var(--line);
    object-fit: contain;
  }
}

.file-title {
  font-size: 20px;
  font-weight: bold;
  text-align: center;
  color: var(--alice);
  word-break: break-word;
  line-height: 1.4;
  margin-bottom: 22px;
}

.meta-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 26px;

  .meta-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 11px 6px;
    border-radius: 10px;
    background: var(--base-fill);
    border: 1px solid var(--light-border);
  }

  .meta-label {
    font-size: 12px;
    color: var(--dim);
  }

  .meta-value {
    font-size: 14px;
    font-weight: bold;
    color: var(--el-text-color-primary);
    text-align: center;
    word-break: break-all;
  }
}

.download-btn {
  width: 100%;
  height: 46px;
  font-size: 16px;
  font-weight: bold;
  border-radius: 10px;
}

.sub-actions {
  margin-top: 12px;
  text-align: center;
}

.state-box {
  text-align: center;
  padding: 20px 0 10px;

  .error-icon {
    color: var(--el-color-primary);
    opacity: .7;
    margin-bottom: 16px;
  }

  .error-text {
    font-size: 16px;
    font-weight: bold;
    color: var(--alice);
  }

  .error-sub {
    margin-top: 8px;
    font-size: 12px;
    color: var(--dim);
    word-break: break-all;
  }
}

@media (max-width: 560px) {
  .share-card {
    padding: 24px 20px 22px;
  }
  .meta-grid {
    grid-template-columns: 1fr;
  }
}
</style>
