<template>
  <div class="note-page">
    <div class="toolbar">
      <div class="toolbar-left">
        <span class="page-title">
          <Icon icon="hugeicons:note-01" width="20" height="20" />
          {{ $t('notes') }}
        </span>
        <button type="button" class="native-primary-button" @click.stop="openAdd">
          <Icon icon="ion:add-outline" width="17" height="17" />
          <span>{{ $t('noteAdd') }}</span>
        </button>
        <span class="count-tip">{{ $t('noteCount', { count: total }) }}</span>
      </div>
      <div class="toolbar-right">
        <el-input
            v-model="keyword"
            class="search-input"
            clearable
            :placeholder="$t('noteSearchPlaceholder')"
            @input="onKeywordInput"
            @keyup.enter="loadList"
            @clear="loadList"
        >
          <template #append>
            <el-button @click="loadList">
              <Icon icon="iconoir:search" width="16" height="16" />
            </el-button>
          </template>
        </el-input>
        <el-button circle text @click="loadList">
          <Icon icon="ion:reload" width="18" height="18" />
        </el-button>
      </div>
    </div>

    <div class="board-area" v-loading="loading">
      <div v-if="!loading && !list.length" class="empty-tip">
        <Icon icon="hugeicons:note-01" width="44" height="44" />
        <div>{{ keyword ? $t('noteNoMatch') : $t('noteEmpty') }}</div>
      </div>
      <div v-else class="note-grid">
        <div
            v-for="row in list"
            :key="row.noteId"
            class="note-card"
            :class="['tone-' + (row.color || 'green'), { pinned: row.pinned }]"
            role="button"
            tabindex="0"
            @click="openDetail(row)"
            @keyup.enter="openDetail(row)"
        >
          <div class="note-card-top">
            <span class="note-card-title" :title="row.title">{{ row.title }}</span>
            <Icon v-if="row.pinned" icon="mdi:pin" width="15" height="15" class="pin-flag" />
          </div>
          <div class="note-card-preview">{{ plainPreview(row.content) }}</div>
          <div class="note-card-foot">
            <span class="note-card-time">{{ row.updateTime || row.createTime }}</span>
            <button
                type="button"
                class="note-card-del"
                :aria-label="$t('delete')"
                @click.stop="remove(row)"
            >
              <Icon icon="uiw:delete" width="15" height="15" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 详情弹层：点击板块后查看具体内容，可直接编辑保存 -->
    <div v-if="detailShow" class="note-modal-mask" @click.self="closeDetail">
      <div class="note-modal detail-modal" role="dialog" aria-modal="true" @click.stop>
        <div class="note-modal-header">
          <span>{{ $t('noteDetailTitle') }}</span>
          <div class="header-actions">
            <button
                type="button"
                class="note-modal-action"
                :class="{ active: detail.pinned }"
                :title="$t('notePin')"
                @click="togglePin"
            >
              <Icon :icon="detail.pinned ? 'mdi:pin' : 'mdi:pin-outline'" width="17" height="17" />
            </button>
            <button type="button" class="note-modal-action" :title="$t('noteEditBtn')" @click="startEdit(detail)">
              <Icon icon="hugeicons:edit-03" width="16" height="16" />
            </button>
            <button type="button" class="note-modal-close" aria-label="close" @click="closeDetail">×</button>
          </div>
        </div>
        <div class="detail-body">
          <h3 class="detail-title">{{ detail.title }}</h3>
          <div class="detail-meta">
            <span class="detail-color-dot" :class="'tone-' + (detail.color || 'green')"></span>
            <span>{{ $t('noteCreated') }}: {{ detail.createTime || '-' }}</span>
            <span>{{ $t('noteUpdated') }}: {{ detail.updateTime || detail.createTime || '-' }}</span>
          </div>
          <div class="detail-content">{{ detail.content || $t('noteNoContent') }}</div>
        </div>
        <div class="note-modal-footer">
          <button type="button" class="native-default-button" @click="closeDetail">{{ $t('close') }}</button>
          <button type="button" class="native-primary-button" @click="startEdit(detail)">{{ $t('noteEditBtn') }}</button>
        </div>
      </div>
    </div>

    <!-- 新增 / 编辑弹层 -->
    <div v-if="editShow" class="note-modal-mask" @click.self="closeEdit">
      <div class="note-modal" role="dialog" aria-modal="true" @click.stop>
        <div class="note-modal-header">
          <span>{{ editing ? $t('noteEdit') : $t('noteAdd') }}</span>
          <button type="button" class="note-modal-close" aria-label="close" @click="closeEdit">×</button>
        </div>
        <form class="note-form" @submit.prevent="submit">
          <div class="note-field">
            <label class="field-label" for="note-title">{{ $t('noteTitle') }} <span class="required-star">*</span></label>
            <input id="note-title" v-model="form.title" type="text" class="native-text-input"
                   maxlength="100" :placeholder="$t('noteTitlePlaceholder')" autocomplete="off" />
          </div>
          <div class="note-field">
            <label class="field-label">{{ $t('noteColor') }}</label>
            <div class="color-row">
              <button
                  v-for="tone in tones"
                  :key="tone"
                  type="button"
                  class="color-swatch"
                  :class="['tone-' + tone, { chosen: form.color === tone }]"
                  :aria-label="tone"
                  @click="form.color = tone"
              ></button>
            </div>
          </div>
          <div class="note-field">
            <label class="field-label" for="note-content">{{ $t('noteContent') }}</label>
            <textarea id="note-content" v-model="form.content" class="native-textarea" rows="10"
                      maxlength="50000" :placeholder="$t('noteContentPlaceholder')"></textarea>
          </div>
          <div class="note-modal-footer">
            <button type="button" class="native-default-button" @click="closeEdit">{{ $t('cancel') }}</button>
            <button type="submit" class="native-primary-button" :disabled="submitting">
              {{ $t('save') }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Icon } from '@iconify/vue';
import { useI18n } from 'vue-i18n';
import { noteList, noteDetail, noteAdd, noteUpdate, noteDelete, noteTogglePin } from '@/request/note.js';

defineOptions({ name: 'note' });

const { t } = useI18n();

const tones = ['green', 'purple', 'gold', 'blue', 'red', 'gray'];

const list = ref([]);
const total = ref(0);
const keyword = ref('');
const loading = ref(false);
const detailShow = ref(false);
const editShow = ref(false);
const submitting = ref(false);
const editing = ref(null);
const detail = reactive({ noteId: 0, title: '', content: '', color: 'green', pinned: 0, createTime: '', updateTime: '' });
const form = reactive({ title: '', content: '', color: 'green' });
let searchTimer = null;

function plainPreview(content) {
    const text = String(content || '').replace(/\s+/g, ' ').trim();
    return text.length > 90 ? text.slice(0, 90) + '…' : (text || t('noteNoContent'));
}

async function loadList() {
    loading.value = true;
    try {
        const data = await noteList(keyword.value.trim());
        list.value = data.list || [];
        total.value = data.total ?? list.value.length;
    } finally {
        loading.value = false;
    }
}

function onKeywordInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadList, 250);
}

function fillTarget(row) {
    detail.noteId = row.noteId;
    detail.title = row.title;
    detail.content = row.content || '';
    detail.color = row.color || 'green';
    detail.pinned = row.pinned;
    detail.createTime = row.createTime;
    detail.updateTime = row.updateTime;
}

function openDetail(row) {
    fillTarget(row);
    detailShow.value = true;
    // 列表内容为截断预览，点开板块后拉取全文
    noteDetail(row.noteId).then((data) => {
        if (data && data.noteId === row.noteId) {
            detail.content = data.content || '';
            detail.title = data.title || detail.title;
            detail.color = data.color || detail.color;
            detail.pinned = data.pinned ?? detail.pinned;
            detail.createTime = data.createTime || detail.createTime;
            detail.updateTime = data.updateTime || detail.updateTime;
        }
    }).catch(() => {});
}

function closeDetail() {
    detailShow.value = false;
}

function openAdd() {
    editing.value = null;
    form.title = '';
    form.content = '';
    form.color = 'green';
    editShow.value = true;
}

function startEdit(row) {
    editing.value = row;
    form.title = row.title || '';
    form.content = row.content || '';
    form.color = row.color || 'green';
    detailShow.value = false;
    editShow.value = true;
}

function closeEdit() {
    editShow.value = false;
}

async function submit() {
    const title = form.title.trim();
    if (!title) {
        ElMessage.warning(t('noteTitleRequired'));
        return;
    }
    submitting.value = true;
    try {
        if (editing.value) {
            await noteUpdate(editing.value.noteId, title, form.content, form.color);
        } else {
            await noteAdd(title, form.content, form.color);
        }
        editShow.value = false;
        ElMessage.success(t('saveSuccessMsg'));
        await loadList();
    } finally {
        submitting.value = false;
    }
}

async function togglePin() {
    await noteTogglePin(detail.noteId);
    detail.pinned = detail.pinned ? 0 : 1;
    const row = list.value.find(item => item.noteId === detail.noteId);
    if (row) row.pinned = detail.pinned;
    await loadList();
}

function remove(row) {
    ElMessageBox.confirm(t('noteDeleteConfirm', { name: row.title }), t('delete'), {
        confirmButtonText: t('confirm'),
        cancelButtonText: t('cancel'),
        type: 'warning'
    }).then(async () => {
        await noteDelete(row.noteId);
        if (detail.noteId === row.noteId) detailShow.value = false;
        ElMessage.success(t('deleteSuccessMsg'));
        await loadList();
    }).catch(() => {});
}

onMounted(loadList);
</script>

<style lang="scss" scoped>
.note-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 14px 16px;
  box-sizing: border-box;
  background: var(--el-bg-color);
  border-radius: 8px;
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

  .page-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 16px;
    font-weight: bold;
    color: var(--el-color-primary);
  }

  .count-tip {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }
}

.native-primary-button,
.native-default-button {
  min-height: 32px;
  padding: 7px 14px;
  border-radius: 6px;
  font-size: 14px;
  line-height: 18px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  transition: opacity .15s, background-color .15s;
}

.native-primary-button {
  color: var(--on-accent);
  background: var(--el-color-primary);
  border: 1px solid var(--el-color-primary);
}

.native-primary-button:hover {
  background: var(--el-color-primary-light-3);
  border-color: var(--el-color-primary-light-3);
}

.native-default-button {
  color: var(--el-text-color-primary);
  background: transparent;
  border: 1px solid var(--el-border-color);
}

.native-default-button:hover {
  background: rgba(var(--el-color-primary-rgb), .1);
}

.native-primary-button:disabled {
  cursor: not-allowed;
  opacity: .6;
}

.native-text-input {
  width: 100%;
  height: 36px;
  padding: 8px 11px;
  color: var(--el-text-color-primary);
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  font-size: 14px;
  box-sizing: border-box;
}

.native-textarea {
  width: 100%;
  min-height: 200px;
  padding: 10px 11px;
  color: var(--el-text-color-primary);
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  font-size: 14px;
  line-height: 1.7;
  resize: vertical;
  box-sizing: border-box;
  font-family: inherit;
}

.native-text-input::placeholder,
.native-textarea::placeholder {
  color: var(--el-text-color-placeholder);
}

.native-text-input:focus,
.native-textarea:focus {
  border-color: var(--el-color-primary);
  box-shadow: 0 0 0 2px rgba(var(--el-color-primary-rgb), .15);
  outline: none;
}

/* 板块卡片栅格 */
.board-area {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.note-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 14px;
  padding: 4px 2px 18px;
}

.note-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 150px;
  padding: 14px 14px 10px;
  border-radius: 10px;
  cursor: pointer;
  border: 1px solid var(--note-line, var(--el-border-color-light));
  background: var(--note-bg, var(--el-fill-color-lighter));
  transition: transform .22s ease, box-shadow .22s ease, border-color .22s ease;

  &:hover {
    transform: translateY(-3px);
    border-color: var(--note-accent, var(--el-color-primary));
    box-shadow: 0 10px 24px rgba(0, 0, 0, .35);
  }

  &.pinned::after {
    content: '';
    position: absolute;
    top: 0;
    right: 0;
    border: 10px solid transparent;
    border-top-color: var(--note-accent, var(--el-color-primary));
    border-right-color: var(--note-accent, var(--el-color-primary));
    border-radius: 0 10px 0 0;
  }
}

.tone-green  { --note-accent: #4caf50; --note-bg: rgba(76, 175, 80, .10);  --note-line: rgba(76, 175, 80, .35); }
.tone-purple { --note-accent: #a277ff; --note-bg: rgba(162, 119, 255, .12); --note-line: rgba(162, 119, 255, .38); }
.tone-gold   { --note-accent: #d9a514; --note-bg: rgba(217, 165, 20, .12);  --note-line: rgba(217, 165, 20, .38); }
.tone-blue   { --note-accent: #4d9fff; --note-bg: rgba(77, 159, 255, .12);  --note-line: rgba(77, 159, 255, .38); }
.tone-red    { --note-accent: #ff7a70; --note-bg: rgba(255, 122, 112, .12); --note-line: rgba(255, 122, 112, .38); }
.tone-gray   { --note-accent: #9aa4ae; --note-bg: rgba(154, 164, 174, .12); --note-line: rgba(154, 164, 174, .38); }

.note-card-top {
  display: flex;
  align-items: flex-start;
  gap: 6px;

  .note-card-title {
    flex: 1;
    min-width: 0;
    font-size: 15px;
    font-weight: bold;
    color: var(--el-text-color-primary);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-all;
  }

  .pin-flag {
    flex-shrink: 0;
    color: var(--note-accent, var(--el-color-primary));
    margin-top: 1px;
  }
}

.note-card-preview {
  flex: 1;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-regular);
  word-break: break-all;
}

.note-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;

  .note-card-time {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .note-card-del {
    width: 26px;
    height: 26px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 5px;
    cursor: pointer;
    color: var(--el-text-color-secondary);
    background: transparent;

    &:hover {
      color: var(--el-color-danger);
      background: rgba(255, 122, 112, .14);
    }
  }
}

.empty-tip {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 70px 0;
  color: var(--el-text-color-secondary);

  :deep(.svg-icon),
  svg {
    color: var(--el-color-primary);
    opacity: .65;
  }
}

/* 弹层 */
.note-modal-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background: rgba(0, 0, 0, .6);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.note-modal {
  width: 520px;
  max-width: 100%;
  max-height: calc(100vh - 48px);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-light);
  border-radius: 10px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, .45);
  padding: 18px 20px;
  color: var(--el-text-color-primary);
}

.detail-modal {
  width: 620px;
}

.note-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 17px;
  font-weight: bold;
  margin-bottom: 14px;
  flex-shrink: 0;

  .header-actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }
}

.note-modal-action {
  width: 28px;
  height: 28px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  background: transparent;
  border: none;
  border-radius: 5px;

  &:hover {
    color: var(--el-color-primary);
    background: rgba(var(--el-color-primary-rgb), .12);
  }

  &.active {
    color: var(--el-color-primary);
  }
}

.note-modal-close {
  width: 28px;
  height: 28px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  background: transparent;
  border: none;
  border-radius: 5px;
  font-size: 22px;
  line-height: 1;

  &:hover {
    color: var(--el-text-color-primary);
    background: rgba(var(--el-color-primary-rgb), .12);
  }
}

.detail-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;

  .detail-title {
    margin: 0 0 8px;
    font-size: 19px;
    word-break: break-all;
  }

  .detail-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    margin-bottom: 14px;

    .detail-color-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--note-accent, var(--el-color-primary));
    }
  }

  .detail-content {
    white-space: pre-wrap;
    word-break: break-all;
    font-size: 14px;
    line-height: 1.8;
    color: var(--el-text-color-regular);
    padding: 14px;
    border-radius: 8px;
    background: var(--note-bg, var(--el-fill-color-lighter));
    border: 1px solid var(--note-line, var(--el-border-color-lighter));
  }
}

.note-form {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 2px;
}

.note-field + .note-field {
  margin-top: 16px;
}

.field-label {
  display: block;
  margin-bottom: 6px;
  font-size: 14px;
  color: var(--el-text-color-regular);
}

.required-star {
  color: var(--el-color-danger);
}

.color-row {
  display: flex;
  gap: 10px;

  .color-swatch {
    width: 26px;
    height: 26px;
    padding: 0;
    border-radius: 50%;
    cursor: pointer;
    border: 2px solid var(--note-line, var(--el-border-color));
    background: var(--note-bg, var(--el-fill-color));
    transition: transform .15s ease, box-shadow .15s ease;

    &:hover {
      transform: scale(1.12);
    }

    &.chosen {
      border-color: var(--note-accent, var(--el-color-primary));
      box-shadow: 0 0 0 3px rgba(var(--el-color-primary-rgb), .18), inset 0 0 0 2px var(--el-bg-color);
    }
  }
}

.note-modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
  flex-shrink: 0;
}

@media (max-width: 767px) {
  .note-grid {
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 10px;
  }

  .note-card {
    min-height: 128px;
    padding: 12px 12px 8px;
  }

  .toolbar .search-input {
    width: 100%;
  }
}
</style>
