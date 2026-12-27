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

      <div v-if="loading" class="state-box" v-loading="loading" style="min-height: 220px"></div>

      <div v-else-if="errorMsg" class="state-box">
        <div class="error-icon">
          <Icon icon="ep:document" width="46" height="46" />
        </div>
        <div class="error-text">{{ $t('shareNotFoundTip') }}</div>
        <div class="error-sub">{{ errorMsg }}</div>
      </div>

      <div v-else-if="needPwd" class="state-box pwd-gate">
        <div class="error-icon">
          <Icon icon="mdi:lock-outline" width="46" height="46" />
        </div>
        <div class="error-text">{{ $t('needPwdTitle') }}</div>
        <div class="error-sub">{{ $t('needPwdSub') }}</div>
        <el-input
            v-model="pwdInput"
            :placeholder="$t('pwdInputPlaceholder')"
            clearable
            maxlength="30"
            class="pwd-input"
            @keyup.enter="submitPwd"
        />
        <div v-if="pwdError" class="pwd-error">{{ pwdError }}</div>
        <el-button type="primary" size="large" class="pwd-btn" :loading="pwdLoading" @click="submitPwd">
          {{ $t('confirm') }}
        </el-button>
      </div>

      <template v-else-if="info">
        <!-- 文件夹分享视图 -->
        <template v-if="info.isFolderShare">
          <div class="file-hero">
            <div class="file-icon-wrap folder-hero">
              <Icon icon="ep:folder-opened" width="56" height="56" />
            </div>
          </div>
          <h1 class="file-title">
            {{ info.isMultiple ? `${multiTitle}（${files.length}）` : info.name }}
          </h1>
        </template>

        <!-- 单文件视图 -->
        <template v-else-if="!isMultiple">
          <div class="file-hero">
            <img
                v-if="isImage && !imgError"
                :src="previewUrl"
                :alt="info.name"
                class="file-preview"
                @error="imgError = true"
            />
            <div v-else class="file-icon-wrap">
              <Icon :icon="isImage ? 'mc:picture' : (!files.length ? 'ep:folder-opened' : 'ep:document')" width="56" height="56" />
            </div>
          </div>
          <h1 class="file-title">{{ info.name }}</h1>
        </template>

        <!-- 多文件视图 -->
        <template v-else-if="isMultiple">
          <h1 class="file-title">{{ multiTitle }}（{{ files.length }}）</h1>
          <div class="multi-panel">
            <div class="multi-toolbar">
              <el-checkbox
                  :model-value="allChecked"
                  :indeterminate="indeterminate"
                  @change="toggleAll"
              >{{ $t('selectAllFiles') }}</el-checkbox>
              <span class="sel-count">{{ $t('selectedCount', { count: selectedIds.length }) }}</span>
            </div>
            <div class="multi-list">
              <div v-for="f in files" :key="f.driveId" class="multi-row">
                <el-checkbox
                    :model-value="selectedIds.includes(f.driveId)"
                    @change="(v) => toggleOne(f.driveId, v)"
                    style="margin-right: 8px"
                />
                <Icon icon="mc:picture" v-if="(f.mimeType || '').startsWith('image/')" width="20" height="20" class="row-icon" />
                <Icon icon="ep:document" v-else width="20" height="20" class="row-icon" />
                <div class="row-main" :title="f.name">
                  <div class="row-name">{{ f.name }}</div>
                  <div v-if="dirOf(f)" class="row-path">{{ dirOf(f) }}</div>
                  <div class="row-size">{{ formatSize(f.size) }}</div>
                </div>
                <el-button link type="primary" size="small" @click="downloadOne(f)">
                  {{ $t('download') }}
                </el-button>
              </div>
            </div>
          </div>
        </template>

        <div class="meta-grid">
          <div class="meta-item">
            <span class="meta-label">{{ isMultiple ? $t('totalSizeLabel') : $t('fileSize') }}</span>
            <span class="meta-value">{{ formatSize(isMultiple ? info.totalSize : info.size) }}</span>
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

        <el-button v-if="!isMultiple && files.length" type="primary" size="large" class="download-btn" @click="downloadOne()">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" style="margin-right: 8px">
            <path d="M11 3h2v10h4l-5 5-5-5h4V3zM5 19h14v2H5v-2z"/>
          </svg>
          {{ $t('downloadFile') }}
        </el-button>
        <template v-else>
          <el-button type="primary" size="large" class="download-btn" :disabled="!selectedIds.length" @click="downloadSelected">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" style="margin-right: 8px">
              <path d="M11 3h2v10h4l-5 5-5-5h4V3zM5 19h14v2H5v-2z"/>
            </svg>
            {{ $t('downloadSelected', { count: selectedIds.length }) }}
          </el-button>
          <div class="multi-dl-tip">{{ $t('multiDownloadTip') }}</div>
        </template>

        <div class="sub-actions">
          <el-button link type="primary" @click="copyShareLink">{{ $t('copyLink') }}</el-button>
        </div>

        <div class="drive-save-box">
          <!-- 转存成功结果 -->
          <template v-if="saveResult">
            <div class="save-success-head">
              <Icon icon="mdi:check-circle" width="24" height="24" />
              <span>{{ $t('savedCountTitle', { count: saveResult.saved.length }) }}</span>
            </div>
            <div class="saved-name">{{ savedNamesPreview }}</div>
            <div v-if="saveResult.failed && saveResult.failed.length" class="partial-fail">
              {{ $t('partialFailTip', { count: saveResult.failed.length }) }}
            </div>
            <div class="save-btn-row">
              <el-button type="primary" size="large" @click="goDrive">
                <Icon icon="mc:folder" width="18" height="18" style="margin-right: 6px" />
                {{ $t('openMyDrive') }}
              </el-button>
              <el-button size="large" @click="saveResult = null">{{ $t('saveAgain') }}</el-button>
            </div>
          </template>

          <!-- 已登录：选目录并转存 -->
          <template v-else-if="currentUser">
            <div class="login-user-row">
              <div class="login-user-info">
                <Icon icon="mdi:account-circle" width="18" height="18" style="flex-shrink: 0" />
                <span class="dim-label">{{ $t('loggedInAs') }}:</span>
                <span class="user-email">{{ currentUser.email }}</span>
              </div>
              <el-button link type="primary" size="small" @click="switchAccount">{{ $t('switchAccount') }}</el-button>
            </div>

            <div class="folder-label">{{ $t('chooseFolderLabel') }}</div>
            <el-tree-select
                v-model="targetFolderId"
                :data="folderTree"
                node-key="driveId"
                :props="{ label: 'name', children: 'children' }"
                check-strictly
                default-expand-all
                :render-after-expand="false"
                size="large"
                style="width: 100%; margin-bottom: 12px"
            />

            <div class="save-sub">{{ $t('saveToDriveSub') }}</div>
            <el-button
                type="primary"
                size="large"
                class="save-drive-btn"
                :loading="saving"
                :disabled="isMultiple && !selectedIds.length"
                @click="doSave"
            >
              <Icon icon="mdi:folder-download-outline" width="20" height="20" style="margin-right: 8px" />
              {{ $t('saveToDrive') }}{{ isMultiple ? ` (${selectedIds.length})` : '' }}
            </el-button>
          </template>

          <!-- 未登录：内嵌邮箱登录 -->
          <template v-else>
            <div class="save-box-title">
              <Icon icon="mdi:cloud-upload-outline" width="19" height="19" style="margin-right: 6px" />
              {{ $t('saveToDriveTitle') }}
            </div>
            <div class="save-sub">{{ $t('shareLoginSub') }}</div>

            <div class="share-login-form">
              <el-input
                  v-model="loginForm.email"
                  :placeholder="$t('emailPlaceholder')"
                  :class="isAppendDomain ? 'suffix-input' : ''"
                  autocomplete="off"
                  clearable
                  @keyup.enter="doLogin"
              >
                <template #append v-if="isAppendDomain">
                  <div class="suffix-trigger" @click.stop="openSelect">
                    <el-select ref="mySelect" v-model="suffix" class="select">
                      <el-option v-for="d in domainList" :key="d" :label="d" :value="d" />
                    </el-select>
                    <span>{{ suffix }}</span>
                    <Icon class="setting-icon" icon="mingcute:down-small-fill" width="18" height="18" />
                  </div>
                </template>
              </el-input>

              <el-input
                  v-model="loginForm.password"
                  type="password"
                  show-password
                  :placeholder="$t('passwordPlaceholder')"
                  autocomplete="off"
                  @keyup.enter="doLogin"
              />

              <div v-if="loginError" class="login-error">{{ loginError }}</div>

              <el-button type="primary" size="large" class="save-drive-btn" :loading="loginLoading" @click="doLogin">
                <Icon icon="mdi:login" width="20" height="20" style="margin-right: 8px" />
                {{ $t('loginThenChoose') }}
              </el-button>

              <div class="login-foot-link">
                <a href="/login">{{ $t('noAccount') }} {{ $t('loginSwitch') }}</a>
              </div>
            </div>
          </template>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { Icon } from '@iconify/vue';
import { ElMessage } from 'element-plus';
import dayjs from 'dayjs';
import { useSettingStore } from '@/store/setting.js';
import {
  driveShareInfo,
  driveShareDownloadUrl,
  driveSaveShare,
  sharePageLogin,
  driveFolderList
} from '@/request/drive.js';
import { loginUserInfo } from '@/request/my.js';
import { isEmail } from '@/utils/verify-utils.js';

const route = useRoute();
const { t } = useI18n();
const settingStore = useSettingStore();

const code = String(route.params.code || '');
const info = ref(null);
const loading = ref(true);
const errorMsg = ref('');
const imgError = ref(false);
const selectedIds = ref([]);

const currentUser = ref(null);
const saveResult = ref(null);
const saving = ref(false);
const loginLoading = ref(false);
const loginError = ref('');
const loginForm = reactive({ email: '', password: '' });
const suffix = ref('');
const mySelect = ref(null);
const openSelect = () => {
  mySelect.value?.toggleMenu();
};

const sharePwd = ref('');
const needPwd = ref(false);
const pwdInput = ref('');
const pwdLoading = ref(false);
const pwdError = ref('');

const folderList = ref([]);
const targetFolderId = ref(0);

const siteTitle = computed(() => settingStore.settings?.title || 'Cloud Mail');
const files = computed(() => info.value?.files || []);
const isMultiple = computed(() => files.value.length > 1);
const multiTitle = computed(() => (info.value?.isFolderShare && info.value?.name) ? info.value.name : t('shareFileTitle'));

function dirOf(f) {
  const segs = String(f.path || '').split('/').filter(Boolean);
  if (segs.length > 1) segs.pop();
  else return '';
  return segs.join(' / ');
}
const isImage = computed(() => !isMultiple.value && (info.value?.mimeType || '').startsWith('image/'));
const previewUrl = computed(() => {
  const fid = files.value[0]?.driveId;
  return driveShareDownloadUrl(code, true, isMultiple.value ? undefined : fid, sharePwd.value);
});

const domainList = computed(() => settingStore.domainList || []);
const isAppendDomain = computed(() => Number(settingStore.settings?.loginDomain) === 0 && domainList.value.length > 0);

const allChecked = computed(() => files.value.length > 0 && selectedIds.value.length === files.value.length);
const indeterminate = computed(() => selectedIds.value.length > 0 && selectedIds.value.length < files.value.length);

const folderTree = computed(() => {
  const map = new Map();
  for (const f of folderList.value) {
    map.set(f.driveId, { driveId: f.driveId, name: f.name, children: [] });
  }
  const roots = [];
  for (const node of map.values()) {
    const p = Number(node.parentId || 0);
    if (p && map.has(p)) map.get(p).children.push(node);
    else roots.push(node);
  }
  return [{ driveId: 0, name: t('rootFolder'), children: roots }];
});

const savedNamesPreview = computed(() => {
  if (!saveResult.value?.saved?.length) return '';
  const names = saveResult.value.saved.map(s => s.name);
  return names.slice(0, 3).join('、') + (names.length > 3 ? ` ...` : '');
});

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

function applyTitle(data) {
  document.title = data.isFolderShare && data.name
      ? `${data.name} - ${siteTitle.value}`
      : (data.isMultiple ? `${data.fileCount} files - ${siteTitle.value}` : `${data.name} - ${siteTitle.value}`);
}

async function loadInfo() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const data = await driveShareInfo(code, sharePwd.value);
    if (data?.needPassword) {
      needPwd.value = true;
      return;
    }
    needPwd.value = false;
    info.value = data;
    selectedIds.value = (data.files || []).map(f => f.driveId);
    applyTitle(data);
  } catch (e) {
    errorMsg.value = e?.message || '';
  } finally {
    loading.value = false;
  }
}

async function submitPwd() {
  if (pwdLoading.value) return;
  const p = pwdInput.value.trim();
  if (!p) {
    pwdError.value = t('pwdInputPlaceholder');
    return;
  }
  pwdLoading.value = true;
  pwdError.value = '';
  try {
    const data = await driveShareInfo(code, p);
    if (data?.needPassword) {
      pwdError.value = t('pwdError');
      return;
    }
    sharePwd.value = p;
    needPwd.value = false;
    info.value = data;
    selectedIds.value = (data.files || []).map(f => f.driveId);
    applyTitle(data);
  } catch (e) {
    pwdError.value = e?.message || t('pwdError');
  } finally {
    pwdLoading.value = false;
  }
}

function triggerDownloadUrl(url, name) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name || 'file';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function bumpDownloadCount() {
  if (info.value) {
    setTimeout(() => {
      info.value.downloadCount = (info.value.downloadCount || 0) + 1;
    }, 600);
  }
}

function downloadOne(file) {
  const target = file || files.value[0];
  if (!target) return;
  triggerDownloadUrl(driveShareDownloadUrl(code, false, target.driveId, sharePwd.value), target.name);
  bumpDownloadCount();
}

async function downloadSelected() {
  const targets = files.value.filter(f => selectedIds.value.includes(f.driveId));
  for (let i = 0; i < targets.length; i++) {
    downloadOne(targets[i]);
    if (i < targets.length - 1) {
      await new Promise(r => setTimeout(r, 450));
    }
  }
}

function toggleAll(val) {
  selectedIds.value = val ? files.value.map(f => f.driveId) : [];
}

function toggleOne(id, val) {
  if (val) {
    if (!selectedIds.value.includes(id)) selectedIds.value.push(id);
  } else {
    selectedIds.value = selectedIds.value.filter(x => x !== id);
  }
}

async function copyShareLink() {
  const url = `${window.location.origin}/share/${code}`;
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

function goDrive() {
  window.location.href = '/drive';
}

async function loadFolders() {
  try {
    folderList.value = await driveFolderList() || [];
  } catch (e) {
    folderList.value = [];
  }
}

async function checkLogin() {
  const token = localStorage.getItem('token');
  if (!token) return;
  try {
    currentUser.value = await loginUserInfo({ noMsg: true });
    loadFolders();
  } catch (e) {
    currentUser.value = null;
    localStorage.removeItem('token');
  }
}

function fullLoginEmail() {
  const raw = (loginForm.email || '').trim();
  return isAppendDomain.value ? raw + suffix.value : raw;
}

async function doLogin() {
  loginError.value = '';
  const email = fullLoginEmail();
  if (!email || !loginForm.password) {
    loginError.value = t('needEmailAndPwd');
    return;
  }
  if (!isEmail(email)) {
    loginError.value = t('invalidEmailTip');
    return;
  }

  loginLoading.value = true;
  try {
    const data = await sharePageLogin(email, loginForm.password);
    if (!data?.token) {
      loginError.value = t('shareLoginFail');
      return;
    }
    localStorage.setItem('token', data.token);
    try {
      currentUser.value = await loginUserInfo({ noMsg: true });
    } catch (e) {
      currentUser.value = { email };
    }
    loadFolders();
  } catch (e) {
    loginError.value = e?.message || t('shareLoginFail');
  } finally {
    loginLoading.value = false;
  }
}

async function doSave() {
  if (saving.value) return;
  if (isMultiple.value && !selectedIds.value.length) return;
  saving.value = true;
  try {
    const res = await driveSaveShare(
        code,
        targetFolderId.value || 0,
        isMultiple.value ? selectedIds.value : undefined,
        sharePwd.value
    );
    saveResult.value = res;
    const count = res?.saved?.length || 0;
    ElMessage({
      message: t('savedCountTitle', { count }),
      type: res?.failed?.length ? 'warning' : 'success',
      plain: true
    });
  } catch (e) {
    if (e?.code === 401) {
      localStorage.removeItem('token');
      currentUser.value = null;
      saveResult.value = null;
      loginError.value = t('shareLoginFail');
      ElMessage({ message: loginError.value, type: 'warning', plain: true });
    } else {
      ElMessage({ message: e?.message || t('serverBusyErrorMsg'), type: 'error', plain: true });
    }
  } finally {
    saving.value = false;
  }
}

function switchAccount() {
  localStorage.removeItem('token');
  currentUser.value = null;
  saveResult.value = null;
  folderList.value = [];
  targetFolderId.value = 0;
  loginForm.password = '';
  loginError.value = '';
}

onMounted(async () => {
  suffix.value = domainList.value[0] || '';
  loadInfo();
  checkLogin();
});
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
  max-width: 560px;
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

.multi-panel {
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--base-fill);
  overflow: hidden;
  margin-bottom: 18px;

  .multi-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line);

    .sel-count {
      font-size: 12px;
      color: var(--dim);
    }
  }

  .multi-list {
    max-height: 260px;
    overflow-y: auto;
  }

  .multi-row {
    display: flex;
    align-items: center;
    padding: 8px 12px;
    border-bottom: 1px solid var(--light-border);

    &:last-child {
      border-bottom: none;
    }

    .row-icon {
      color: var(--el-color-primary);
      flex-shrink: 0;
      margin-right: 8px;
    }

    .row-main {
      flex: 1;
      min-width: 0;
      margin-right: 8px;

      .row-name {
        font-size: 13px;
        color: var(--alice);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .row-path {
        font-size: 11px;
        color: var(--dim);
        margin-top: 1px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .row-size {
        font-size: 11px;
        color: var(--dim);
        margin-top: 2px;
      }
    }
  }
}

.multi-dl-tip {
  margin-top: 8px;
  font-size: 11px;
  color: var(--dim);
  text-align: center;
}

.meta-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 24px;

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

.pwd-gate {
  .pwd-input {
    margin: 18px auto 0;
    max-width: 280px;
  }

  .pwd-error {
    font-size: 12px;
    color: var(--el-color-danger);
    margin-top: 8px;
  }

  .pwd-btn {
    margin-top: 14px;
    width: 280px;
    max-width: 100%;
    font-weight: bold;
    border-radius: 10px;
  }
}

.drive-save-box {
  margin-top: 22px;
  padding-top: 22px;
  border-top: 1px dashed var(--line);

  .save-box-title {
    display: flex;
    align-items: center;
    font-size: 15px;
    font-weight: bold;
    color: var(--alice);
    margin-bottom: 8px;
  }

  .save-sub {
    font-size: 12px;
    color: var(--dim);
    line-height: 1.6;
    margin-bottom: 12px;
  }

  .folder-label {
    font-size: 13px;
    font-weight: bold;
    color: var(--alice);
    margin-bottom: 8px;
  }

  .login-user-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 12px;
    padding: 8px 12px;
    border-radius: 8px;
    background: var(--base-fill);
    border: 1px solid var(--light-border);

    .login-user-info {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      color: var(--el-color-primary);
      font-size: 13px;
      flex-wrap: wrap;
    }

    .dim-label {
      color: var(--dim);
      white-space: nowrap;
    }

    .user-email {
      font-weight: bold;
      color: var(--alice);
      word-break: break-all;
    }
  }

  .share-login-form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .login-error {
    font-size: 12px;
    color: var(--el-color-danger);
    line-height: 1.4;
    margin-top: -4px;
  }

  .login-foot-link {
    text-align: center;
    font-size: 12px;

    a {
      color: var(--el-color-primary);
      text-decoration: none;
      opacity: .85;
    }

    a:hover {
      opacity: 1;
    }
  }

  .save-drive-btn {
    width: 100%;
    font-weight: bold;
    border-radius: 10px;
  }

  .save-success-head {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: 16px;
    font-weight: bold;
    color: var(--lime);
  }

  .saved-name {
    text-align: center;
    font-size: 13px;
    color: var(--el-text-color-primary);
    margin: 10px 0 14px;
    word-break: break-word;
  }

  .partial-fail {
    text-align: center;
    font-size: 12px;
    color: var(--el-color-warning);
    margin-bottom: 14px;
  }

  .save-btn-row {
    display: flex;
    gap: 10px;
    justify-content: center;
    flex-wrap: wrap;

    .el-button + .el-button {
      margin-left: 0;
    }
  }
}

:deep(.suffix-input .el-input-group__append) {
  padding: 0 8px;
  background: var(--el-bg-color);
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
