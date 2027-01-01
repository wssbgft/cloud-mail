<template>
  <div class="drive-page">
    <div class="toolbar">
      <div class="toolbar-left">
        <el-button v-perm="'drive:upload'" type="primary" plain @click="openMkdir">
          <Icon icon="fluent:folder-add-20-regular" width="16" height="16" style="margin-right: 5px" />
          {{ $t('newFolder') }}
        </el-button>
        <el-button v-perm="'drive:upload'" type="primary" :disabled="uploadQueue.length > 0" @click="triggerUpload">
          <Icon icon="mdi:cloud-upload-outline" width="17" height="17" style="margin-right: 5px" />
          {{ $t('uploadFile') }}
        </el-button>
        <el-button v-perm="'drive:upload'" type="primary" :disabled="uploadQueue.length > 0" @click="triggerFolderUpload">
          <Icon icon="mdi:folder-upload-outline" width="17" height="17" style="margin-right: 5px" />
          {{ $t('uploadFolder') }}
        </el-button>
        <el-button v-if="selectedFileIds.length > 0" type="primary" plain @click="shareSelectedFiles">
          <Icon icon="iconoir:share-ios" width="15" height="15" style="margin-right: 4px" />
          {{ $t('share') }} ({{ selectedFileIds.length }})
        </el-button>
        <el-button v-if="selectedIds.length > 0" v-perm="'drive:delete'" type="danger" plain @click="deleteSelected">
          {{ $t('delete') }} ({{ selectedIds.length }})
        </el-button>
      </div>
      <div class="toolbar-right">
        <el-input
            v-model="keyword"
            class="search-input"
            clearable
            :placeholder="$t('searchDrivePlaceholder')"
            @keyup.enter="onSearch"
            @clear="onSearch"
        >
          <template #append>
            <el-button @click="onSearch">
              <Icon icon="iconoir:search" width="16" height="16" />
            </el-button>
          </template>
        </el-input>
        <el-tooltip :content="storageTip" placement="bottom">
          <el-tag class="storage-tag" type="info" effect="plain">{{ storageLabel }}</el-tag>
        </el-tooltip>
        <span class="used-size">{{ $t('usedSpace') }}: {{ formatSize(usedSize) }}</span>
        <el-button circle text @click="loadList">
          <Icon icon="ion:reload" width="18" height="18" />
        </el-button>
      </div>
    </div>

    <div class="path-bar">
      <el-breadcrumb separator="/">
        <el-breadcrumb-item>
          <a class="crumb-link" @click="goRoot">{{ $t('rootFolder') }}</a>
        </el-breadcrumb-item>
        <template v-if="!isSearching">
          <el-breadcrumb-item v-for="item in breadcrumb" :key="item.driveId">
            <a class="crumb-link" @click="goFolder(item.driveId)">{{ item.name }}</a>
          </el-breadcrumb-item>
        </template>
      </el-breadcrumb>
      <span v-if="isSearching" class="search-tip">"{{ keyword }}"</span>
    </div>

    <div class="content-area"
         @dragover.prevent="onDragOver"
         @dragleave.prevent="onDragLeave"
         @drop.prevent="onDrop">
      <div v-if="uploadQueue.length" class="upload-box">
        <div v-for="item in uploadQueue" :key="item.uid" class="upload-item">
          <span class="upload-name" :title="item.name">{{ item.name }}</span>
          <el-progress class="upload-progress" :percentage="item.percent" :status="item.status" :stroke-width="8" />
        </div>
      </div>

      <el-table
          v-loading="loading"
          :data="list"
          :fit="true"
          class="drive-table"
          @selection-change="onSelectionChange"
      >
        <el-table-column type="selection" width="44" />
        <el-table-column :label="$t('fileName')" min-width="260">
          <template #default="{ row }">
            <div class="name-cell" @click="onRowClick(row)">
              <Icon :icon="iconOf(row)" width="22" height="22" class="file-icon" :class="row.isFolder ? 'folder-color' : ''" />
              <span class="file-name" :class="{ 'folder-name': row.isFolder }">{{ row.name }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column :label="$t('fileSize')" width="120">
          <template #default="{ row }">
            {{ row.isFolder ? '-' : formatSize(row.size) }}
          </template>
        </el-table-column>
        <el-table-column :label="$t('uploadTime')" width="180" class-name="hide-small-col">
          <template #default="{ row }">
            {{ formatTime(row.createTime) }}
          </template>
        </el-table-column>
        <el-table-column :label="$t('actions')" :width="isMobile ? 215 : 305" fixed="right">
          <template #default="{ row }">
            <template v-if="!row.isFolder">
              <el-button v-if="canPreview(row)" link type="primary" size="small" @click.stop="preview(row)">
                {{ $t('preview') }}
              </el-button>
              <el-button link type="primary" size="small" @click.stop="download(row)">
                {{ $t('download') }}
              </el-button>
            </template>
            <el-button
                link
                type="primary"
                size="small"
                @click.stop="shareItem(row)"
            >
              {{ $t('share') }}
            </el-button>
            <el-button v-perm="'drive:upload'" link type="primary" size="small" @click.stop="openRename(row)">
              {{ $t('rename') }}
            </el-button>
            <el-button v-perm="'drive:delete'" link type="danger" size="small" @click.stop="removeItems([row])">
              {{ $t('delete') }}
            </el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty :description="$t('driveEmpty')" :image-size="110" />
        </template>
      </el-table>

      <div v-if="dragging && hasUploadPerm" class="drag-mask">
        <div class="drag-tip">
          <Icon icon="mdi:cloud-upload-outline" width="52" height="52" />
          <div style="margin-top: 10px; font-size: 15px">{{ $t('dragTip') }}</div>
        </div>
      </div>
    </div>

    <input ref="fileInputRef" type="file" multiple style="display: none" @change="onFileChange" />
    <input ref="folderInputRef" type="file" webkitdirectory directory multiple style="display: none" @change="onFolderChange" />

    <el-dialog v-model="nameDialog.show" :title="nameDialog.title" width="380px">
      <el-input
          v-model="nameDialog.name"
          :placeholder="$t('fileNamePlaceholder')"
          maxlength="200"
          @keyup.enter="submitNameDialog"
      />
      <template #footer>
        <el-button @click="nameDialog.show = false">{{ $t('cancel') || '取消' }}</el-button>
        <el-button type="primary" :loading="nameDialog.loading" @click="submitNameDialog">{{ $t('save') }}</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="previewDialog.show" :title="previewDialog.name" width="780px" destroy-on-close @close="closePreview">
      <div v-loading="previewDialog.loading" class="preview-body">
        <img v-if="previewDialog.kind === 'image' && previewDialog.url" :src="previewDialog.url" class="preview-img" />
        <iframe v-else-if="previewDialog.kind === 'pdf' && previewDialog.url" :src="previewDialog.url" class="preview-frame" />
        <pre v-else-if="previewDialog.kind === 'text'" class="preview-text">{{ previewDialog.text }}</pre>
      </div>
    </el-dialog>

    <el-dialog v-model="shareDialog.show" :title="$t('share')" width="420px">
      <div class="share-dialog-body">
        <div class="share-dialog-tip share-dialog-strong">{{ $t('sharePwdLabel') }}</div>
        <div class="share-pwd-row">
          <el-input
              v-model="shareDialog.password"
              :placeholder="$t('sharePwdOptional')"
              clearable
              maxlength="30"
              @keyup.enter="confirmShare"
          />
          <el-button link type="primary" @click="randomPwd">{{ $t('randomPwd') }}</el-button>
        </div>
        <div class="share-dialog-tip">{{ $t('sharePwdTip') }}</div>
      </div>
      <template #footer>
        <el-button @click="shareDialog.show = false">{{ $t('cancel') }}</el-button>
        <el-button type="primary" :loading="shareDialog.loading" @click="confirmShare">{{ $t('createShareLink') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { Icon } from '@iconify/vue';
import dayjs from 'dayjs';
import { ElMessage, ElMessageBox } from 'element-plus';
import { driveList, driveMkdir, driveRename, driveUpload, driveDelete, driveFetchBlob, saveBlobAsFile, driveCreateShare, driveFolderList } from '@/request/drive.js';
import { hasPerm } from '@/perm/perm.js';

const { t } = useI18n();

const list = ref([]);
const loading = ref(false);
const parentId = ref(0);
const breadcrumb = ref([]);
const keyword = ref('');
const usedSize = ref(0);
const storageType = ref('KV');
const selectedIds = ref([]);
const fileInputRef = ref(null);
const folderInputRef = ref(null);
const uploadQueue = ref([]);
const dragging = ref(false);
const previewUrls = ref([]);

const isMobile = window.innerWidth < 767;
const isSearching = computed(() => keyword.value.trim() !== '');
const hasUploadPerm = computed(() => hasPerm('drive:upload'));

const storageLabel = computed(() => storageType.value || 'KV');
const storageTip = computed(() => {
  if (storageType.value === 'R2') return t('storageR2Tip');
  if (storageType.value === 'S3') return t('storageS3Tip');
  return t('storageKvTip');
});

const nameDialog = ref({
  show: false,
  mode: 'mkdir',
  id: null,
  title: '',
  name: '',
  loading: false
});

const previewDialog = ref({
  show: false,
  loading: false,
  kind: '',
  name: '',
  url: '',
  text: ''
});

const shareDialog = reactive({
  show: false,
  loading: false,
  password: '',
  ids: []
});

function formatSize(bytes) {
  const size = Number(bytes || 0);
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
  return (size / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

function formatTime(time) {
  if (!time) return '-';
  const d = dayjs(time.includes('Z') ? time : time + 'Z');
  return d.isValid() ? d.format('YYYY-MM-DD HH:mm') : time;
}

function iconOf(row) {
  if (row.isFolder) return 'mc:folder';
  const type = row.mimeType || '';
  const name = (row.name || '').toLowerCase();
  if (type.startsWith('image/')) return 'mdi:file-image-outline';
  if (type.startsWith('video/')) return 'mdi:file-video-outline';
  if (type.startsWith('audio/')) return 'mdi:file-music-outline';
  if (type.includes('pdf') || name.endsWith('.pdf')) return 'mdi:file-pdf-box';
  if (/\.(zip|rar|7z|tar|gz|bz2)$/.test(name)) return 'mdi:folder-zip-outline';
  if (/\.(doc|docx)$/.test(name)) return 'mdi:file-word-outline';
  if (/\.(xls|xlsx|csv)$/.test(name)) return 'mdi:file-excel-outline';
  if (/\.(ppt|pptx)$/.test(name)) return 'mdi:file-powerpoint-outline';
  if (/\.(js|ts|py|html|css|json|java|c|cpp|go|rs|md|vue)$/.test(name)) return 'mdi:file-code-outline';
  if (type.startsWith('text/')) return 'mdi:file-document-outline';
  return 'mdi:file-outline';
}

function canPreview(row) {
  const type = row.mimeType || '';
  const name = (row.name || '').toLowerCase();
  return type.startsWith('image/') || type.includes('pdf') || name.endsWith('.pdf') || type.startsWith('text/');
}

async function loadList() {
  loading.value = true;
  try {
    const data = await driveList({
      parentId: isSearching.value ? 0 : parentId.value,
      keyword: keyword.value.trim()
    });
    list.value = data.list || [];
    breadcrumb.value = data.breadcrumb || [];
    usedSize.value = data.usedSize || 0;
    storageType.value = data.storageType || 'KV';
    selectedIds.value = [];
  } catch (e) {
    // 错误提示由拦截器处理
  } finally {
    loading.value = false;
  }
}

function onSearch() {
  loadList();
}

function onRowClick(row) {
  if (row.isFolder) {
    keyword.value = '';
    goFolder(row.driveId);
  } else if (canPreview(row)) {
    preview(row);
  }
}

function goRoot() {
  keyword.value = '';
  parentId.value = 0;
  loadList();
}

function goFolder(id) {
  keyword.value = '';
  parentId.value = id;
  loadList();
}

function onSelectionChange(rows) {
  selectedIds.value = rows.map(r => r.driveId);
}

function triggerUpload() {
  fileInputRef.value && fileInputRef.value.click();
}

function triggerFolderUpload() {
  folderInputRef.value && folderInputRef.value.click();
}

let folderIndexCache = null;
async function getFolderIndex() {
  if (!folderIndexCache) {
    const rows = await driveFolderList() || [];
    folderIndexCache = new Map();
    for (const row of rows) {
      folderIndexCache.set(`${row.parentId}/${row.name}`, row.driveId);
    }
  }
  return folderIndexCache;
}

async function ensureFolderPath(dirParts, rootParentId) {
  if (!dirParts.length) return rootParentId;
  const index = await getFolderIndex();
  let current = rootParentId;
  for (const raw of dirParts) {
    const name = String(raw || '').trim().slice(0, 200);
    if (!name || name === '.' || name === '..') continue;
    const key = `${current}/${name}`;
    if (index.has(key)) {
      current = index.get(key);
      continue;
    }
    const created = await driveMkdir(name, current);
    current = created.driveId;
    index.set(key, current);
  }
  return current;
}

async function uploadFiles(entries) {
  if (!hasUploadPerm.value) return;
  const targetParentId = parentId.value;
  const arr = Array.from(entries || []);
  if (!arr.length) return;

  const items = arr.map(item => {
    if (item && (item.file || item.dir)) return item;
    return { file: item, path: item.webkitRelativePath || item.name };
  });

  let failCount = 0;
  for (const item of items) {
    const relPath = item.dir || item.path || item.file.name;
    const task = {
      uid: `${Date.now()}-${Math.random()}`,
      name: relPath,
      percent: 0,
      status: ''
    };
    uploadQueue.value.push(task);
    try {
      const parts = String(relPath || '').split('/').filter(Boolean);
      const parentForFile = await ensureFolderPath(item.dir ? parts : parts.slice(0, -1), targetParentId);
      if (item.file) {
        await driveUpload(item.file, parentForFile, (e) => {
          if (e.total) {
            task.percent = Math.min(99, Math.round((e.loaded * 100) / e.total));
          }
        });
      }
      task.percent = 100;
      task.status = 'success';
    } catch (err) {
      task.status = 'exception';
      task.percent = 100;
      failCount++;
      ElMessage.error(`${relPath}: ${err?.message || t('uploadFail')}`);
    }
  }

  folderIndexCache = null;
  if (failCount === 0) {
    ElMessage.success(t('uploadSuccess'));
  } else {
    ElMessage.warning(t('uploadPartialFail'));
  }

  await loadList();
  setTimeout(() => {
    uploadQueue.value = uploadQueue.value.filter(i => !i.status);
  }, 1500);
}

function onFileChange(e) {
  uploadFiles(e.target.files);
  e.target.value = '';
}

function onFolderChange(e) {
  const files = Array.from(e.target.files || []);
  if (files.length) {
    uploadFiles(files.map(file => ({
      file,
      path: file.webkitRelativePath || file.name
    })));
  }
  e.target.value = '';
}

function onDragOver(e) {
  if (!hasUploadPerm.value) return;
  if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
    dragging.value = true;
  }
}

function onDragLeave(e) {
  if (e.currentTarget === e.target || e.currentTarget.contains(e.relatedTarget)) {
    dragging.value = false;
  }
}

function readDroppedEntry(entry, prefix = '') {
  if (entry.isFile) {
    return new Promise((resolve, reject) => {
      entry.file(file => resolve([{ file, path: `${prefix}${entry.name}` }]), reject);
    });
  }
  if (entry.isDirectory) {
    const reader = entry.createReader();
    const readBatch = () => new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    return (async () => {
      const children = [];
      while (true) {
        const batch = await readBatch();
        if (!batch.length) break;
        children.push(...batch);
      }
      const out = [];
      for (const child of children) {
        out.push(...await readDroppedEntry(child, `${prefix}${entry.name}/`));
      }
      if (!out.length) out.push({ dir: `${prefix}${entry.name}` });
      return out;
    })();
  }
  return Promise.resolve([]);
}

async function onDrop(e) {
  dragging.value = false;
  if (!hasUploadPerm.value) return;
  const items = e.dataTransfer?.items;
  const entries = items && Array.from(items).map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (entries && entries.length) {
    const out = [];
    for (const entry of entries) {
      out.push(...await readDroppedEntry(entry));
    }
    if (out.length) {
      uploadFiles(out);
      return;
    }
  }
  const files = e.dataTransfer?.files;
  if (files && files.length) {
    uploadFiles(files);
  }
}

function openMkdir() {
  nameDialog.value = {
    show: true,
    mode: 'mkdir',
    id: null,
    title: t('newFolder'),
    name: '',
    loading: false
  };
}

function openRename(row) {
  nameDialog.value = {
    show: true,
    mode: 'rename',
    id: row.driveId,
    title: t('rename'),
    name: row.name,
    loading: false
  };
}

async function submitNameDialog() {
  const name = (nameDialog.value.name || '').trim();
  if (!name) {
    ElMessage.warning(t('fileNamePlaceholder'));
    return;
  }
  nameDialog.value.loading = true;
  try {
    if (nameDialog.value.mode === 'mkdir') {
      await driveMkdir(name, isSearching.value ? parentId.value : parentId.value);
      ElMessage.success(t('mkdirSuccess'));
    } else {
      await driveRename(nameDialog.value.id, name);
      ElMessage.success(t('renameSuccess'));
    }
    nameDialog.value.show = false;
    await loadList();
  } catch (e) {
    // 拦截器已提示
  } finally {
    nameDialog.value.loading = false;
  }
}

async function deleteSelected() {
  if (!selectedIds.value.length) return;
  const items = list.value.filter(i => selectedIds.value.includes(i.driveId));
  await removeItems(items);
}

async function removeItems(rows) {
  const ids = rows.map(r => r.driveId);
  if (!ids.length) return;
  try {
    await ElMessageBox.confirm(t('deleteDriveConfirm'), t('delete'), {
      type: 'warning',
      confirmButtonText: t('delete'),
      cancelButtonText: t('cancel') || '取消'
    });
  } catch (e) {
    return;
  }
  try {
    await driveDelete(ids);
    ElMessage.success(t('deleted') || '已删除');
    await loadList();
  } catch (e) {
    // 拦截器已提示
  }
}


async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      // fall through to legacy copy
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (e) {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

const selectedFileIds = computed(() => list.value.filter(r => selectedIds.value.includes(r.driveId)).map(r => r.driveId));

function openShareDialog(ids) {
  shareDialog.ids = Array.isArray(ids) ? [...ids] : [ids];
  shareDialog.password = '';
  shareDialog.show = true;
}

function randomPwd() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  shareDialog.password = Array.from(bytes, b => chars[b % chars.length]).join('');
}

async function confirmShare() {
  if (shareDialog.loading) return;
  shareDialog.loading = true;
  try {
    await doCreateAndCopyShare(shareDialog.ids, shareDialog.password.trim());
    shareDialog.show = false;
  } catch (e) {
    const msg = e?.response?.data?.message || e?.message || t('shareFail');
    ElMessage.error(msg);
  } finally {
    shareDialog.loading = false;
  }
}

async function doCreateAndCopyShare(idOrIds, password) {
  const data = await driveCreateShare(idOrIds, password);
  const code = data?.code;
  if (!code) throw new Error(t('shareFail'));
  const url = `${window.location.origin}/share/${code}`;
  const copied = await copyText(url);
  if (copied) {
    ElMessage({ message: t('shareLinkCopied'), type: 'success', plain: true });
  } else {
    ElMessageBox.alert(url, t('share'), { confirmButtonText: 'OK' });
  }
}

async function shareSelectedFiles() {
  if (!selectedFileIds.value.length) return;
  openShareDialog(selectedFileIds.value);
}

async function shareItem(row) {
  openShareDialog(row.driveId);
}

async function download(row) {
  try {
    const blob = await driveFetchBlob(row.driveId, false);
    await saveBlobAsFile(blob, row.name, row.mimeType || '');
  } catch (e) {
    ElMessage.error(e.message || t('uploadFail'));
  }
}

async function preview(row) {
  clearPreviewUrls();
  previewDialog.value = {
    show: true,
    loading: true,
    kind: '',
    name: row.name,
    url: '',
    text: ''
  };
  try {
    const blob = await driveFetchBlob(row.driveId, true);
    const type = row.mimeType || blob.type || '';
    const name = (row.name || '').toLowerCase();
    if (type.startsWith('image/')) {
      previewDialog.value.kind = 'image';
      const url = URL.createObjectURL(blob);
      previewUrls.value.push(url);
      previewDialog.value.url = url;
    } else if (type.includes('pdf') || name.endsWith('.pdf')) {
      previewDialog.value.kind = 'pdf';
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      previewUrls.value.push(url);
      previewDialog.value.url = url;
    } else {
      previewDialog.value.kind = 'text';
      const text = await blob.text();
      previewDialog.value.text = text.slice(0, 200000);
    }
  } catch (e) {
    previewDialog.value.show = false;
    ElMessage.error(e.message);
  } finally {
    previewDialog.value.loading = false;
  }
}

function clearPreviewUrls() {
  previewUrls.value.forEach(u => URL.revokeObjectURL(u));
  previewUrls.value = [];
}

function closePreview() {
  clearPreviewUrls();
}

onMounted(loadList);
onUnmounted(clearPreviewUrls);
</script>

<style lang="scss" scoped>
.drive-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 14px 16px;
  box-sizing: border-box;
  background: var(--el-bg-color);
  border-radius: 8px;
  position: relative;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;

  .toolbar-left, .toolbar-right {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .search-input {
    width: 260px;
  }

  .storage-tag {
    font-weight: bold;
  }

  .used-size {
    font-size: 13px;
    color: var(--el-text-color-secondary);
    margin-right: 4px;
  }
}

.path-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 4px 10px;
  border-bottom: 1px solid var(--el-border-color-lighter);

  .crumb-link {
    cursor: pointer;
    color: var(--el-text-color-regular);

    &:hover {
      color: var(--el-color-primary);
    }
  }

  .search-tip {
    font-size: 13px;
    color: var(--el-color-primary);
  }
}

.content-area {
  flex: 1;
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  margin-top: 8px;
}

.upload-box {
  padding: 8px 12px;
  margin-bottom: 8px;
  border-radius: 6px;
  background: var(--el-fill-color-light);
  max-height: 160px;
  overflow: auto;

  .upload-item {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 4px;
  }

  .upload-name {
    width: 240px;
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .upload-progress {
    flex: 1;
  }
}

.drive-table {
  flex: 1;
  width: 100%;
  background: transparent;
}

.name-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  min-width: 0;
  padding: 4px 0;

  .file-icon {
    flex-shrink: 0;
    color: var(--el-color-primary);
  }

  .folder-color {
    color: var(--lime);
  }

  .file-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .folder-name {
    font-weight: 500;
  }
}

.drag-mask {
  position: absolute;
  inset: 0;
  z-index: 20;
  border: 2px dashed var(--el-color-primary);
  border-radius: 10px;
  background: var(--el-color-primary-light-9);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  opacity: 0.95;

  .drag-tip {
    text-align: center;
    color: var(--el-color-primary);
  }
}

.share-dialog-body {
  .share-dialog-tip {
    font-size: 12px;
    color: var(--dim, var(--el-text-color-secondary));
    line-height: 1.5;
    margin: 4px 0 10px;
  }

  .share-dialog-strong {
    font-size: 13px;
    font-weight: bold;
    color: var(--el-text-color-primary);
    margin: 0 0 8px;
  }

  .share-pwd-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 4px;

    .el-button {
      flex-shrink: 0;
    }
  }
}

.preview-body {
  min-height: 220px;
  max-height: 70vh;
  display: flex;
  justify-content: center;
  align-items: center;
  overflow: auto;

  .preview-img {
    max-width: 100%;
    max-height: 68vh;
    object-fit: contain;
  }

  .preview-frame {
    width: 100%;
    height: 65vh;
    border: none;
  }

  .preview-text {
    width: 100%;
    align-self: flex-start;
    white-space: pre-wrap;
    word-break: break-all;
    font-family: var(--font-mono, monospace);
    font-size: 13px;
    margin: 0;
  }
}

@media (max-width: 767px) {
  .drive-page {
    padding: 10px;
  }

  .toolbar .search-input {
    width: 180px;
  }
}
</style>
