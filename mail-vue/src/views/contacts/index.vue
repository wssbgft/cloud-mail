<template>
  <div class="contacts-page">
    <div class="toolbar">
      <div class="toolbar-left">
        <span class="page-title">
          <ContactsIcon :size="20" />
          {{ $t('contacts') }}
        </span>
        <button type="button" class="native-primary-button" @click.stop="openAdd">
          <Icon icon="fluent:person-add-20-regular" width="17" height="17" />
          <span>{{ $t('contactAdd') }}</span>
        </button>
        <span class="count-tip">{{ $t('contactCount', {count: total}) }}</span>
      </div>
      <div class="toolbar-right">
        <el-input
            v-model="keyword"
            class="search-input"
            clearable
            :placeholder="$t('contactSearchPlaceholder')"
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

    <div class="table-wrap">
      <el-table :data="list" v-loading="loading" height="100%" style="width: 100%">
        <el-table-column :label="$t('contactName')" min-width="150">
          <template #default="{row}">
            <div class="contact-name">
              <span class="avatar">{{ (row.name || row.email).slice(0, 1).toUpperCase() }}</span>
              <span>{{ row.name || emailPrefix(row.email) }}</span>
              <el-tag v-if="row.name" size="small" type="info" effect="plain">{{ emailPrefix(row.email) }}</el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="email" :label="$t('contactEmail')" min-width="220" show-overflow-tooltip>
          <template #default="{row}">
            <span class="contact-email">{{ row.email }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="createTime" :label="$t('contactCreated')" width="170">
          <template #default="{row}">
            <span class="create-time">{{ row.createTime || '' }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="$t('contactActions')" width="220" align="right">
          <template #default="{row}">
            <el-button link type="primary" @click="sendTo(row)">
              <Icon icon="cil:send" width="15" height="15" style="margin-right: 3px" />
              {{ $t('contactSendMail') }}
            </el-button>
            <el-button link type="primary" @click="openEdit(row)">{{ $t('edit') }}</el-button>
            <el-button link type="danger" @click="remove(row)">{{ $t('delete') }}</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <div class="empty-tip">
            <ContactsIcon :size="40" />
            <div>{{ keyword ? $t('contactNoMatch') : $t('contactEmpty') }}</div>
          </div>
        </template>
      </el-table>
    </div>

    <div v-if="dialogShow" class="contact-modal-mask" @click.self="dialogShow = false">
      <div class="contact-modal" role="dialog" aria-modal="true" @click.stop>
        <div class="contact-modal-header">
          <span>{{ editing ? $t('contactEdit') : $t('contactAdd') }}</span>
          <button type="button" class="contact-modal-close" aria-label="close" @click="dialogShow = false">×</button>
        </div>
        <form class="contact-form" @submit.prevent="submit">
          <div class="contact-field">
            <label class="field-label" for="contact-email">{{ $t('contactEmail') }} <span class="required-star">*</span></label>
            <input id="contact-email" v-model="form.email" type="email" class="native-text-input"
                   :placeholder="$t('contactEmailPlaceholder')" autocomplete="off" />
          </div>
          <div class="contact-field">
            <label class="field-label" for="contact-name">{{ $t('contactName') }}</label>
            <input id="contact-name" v-model="form.name" type="text" class="native-text-input"
                   :placeholder="$t('contactNamePlaceholder')" autocomplete="off" />
          </div>
          <div class="contact-modal-footer">
            <button type="button" class="native-default-button" @click="dialogShow = false">{{ $t('cancel') }}</button>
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
import ContactsIcon from '@/components/contacts-icon/index.vue';
import { useI18n } from 'vue-i18n';
import { useUiStore } from '@/store/ui.js';
import { contactList, contactAdd, contactUpdate, contactDelete } from '@/request/contact.js';

defineOptions({ name: 'contacts' });

const { t } = useI18n();
const uiStore = useUiStore();

const list = ref([]);
const total = ref(0);
const keyword = ref('');
const loading = ref(false);
const dialogShow = ref(false);
const submitting = ref(false);
const editing = ref(null);
const form = reactive({ email: '', name: '' });
let searchTimer = null;

function emailPrefix(email) {
    return String(email || '').split('@')[0];
}

async function loadList() {
    loading.value = true;
    try {
        const data = await contactList(keyword.value.trim());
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

function openAdd() {
    editing.value = null;
    form.email = '';
    form.name = '';
    dialogShow.value = true;
}

function openEdit(row) {
    editing.value = row;
    form.email = row.email;
    form.name = row.name || '';
    dialogShow.value = true;
}

async function submit() {
    const email = form.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        ElMessage.warning(t('contactInvalidEmailTip'));
        return;
    }
    submitting.value = true;
    try {
        if (editing.value) {
            await contactUpdate(editing.value.contactId, email, form.name.trim());
        } else {
            await contactAdd(email, form.name.trim());
        }
        dialogShow.value = false;
        ElMessage.success(t('saveSuccessMsg'));
        await loadList();
    } finally {
        submitting.value = false;
    }
}

function remove(row) {
    ElMessageBox.confirm(t('contactDeleteConfirm', {name: row.name || row.email}), t('delete'), {
        confirmButtonText: t('confirm'),
        cancelButtonText: t('cancel'),
        type: 'warning'
    }).then(async () => {
        await contactDelete(row.contactId);
        ElMessage.success(t('saveSuccessMsg'));
        await loadList();
    }).catch(() => {});
}

function sendTo(row) {
    uiStore.writerRef.openWithRecipients(row.email);
}

onMounted(loadList);
</script>

<style lang="scss" scoped>
.contacts-page {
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
}

.native-text-input::placeholder {
  color: var(--el-text-color-placeholder);
}

.native-text-input:focus {
  border-color: var(--el-color-primary);
  box-shadow: 0 0 0 2px rgba(var(--el-color-primary-rgb), .15);
}

.table-wrap {
  flex: 1;
  min-height: 0;
  border-radius: 8px;
  overflow: hidden;
}

.contact-name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;

  .avatar {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-weight: bold;
    color: var(--el-color-primary);
    background: color-mix(in srgb, var(--el-color-primary) 16%, transparent);
  }
}

.contact-email {
  font-family: inherit;
  word-break: break-all;
}

.create-time {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.empty-tip {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 40px 0;
  color: var(--el-text-color-secondary);

  :deep(.contacts-icon) {
    color: var(--el-color-primary);
    opacity: .65;
  }
}

.contact-modal-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background: rgba(0, 0, 0, .6);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.contact-modal {
  width: 460px;
  max-width: 100%;
  box-sizing: border-box;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-light);
  border-radius: 10px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, .45);
  padding: 18px 20px;
  color: var(--el-text-color-primary);
}

.contact-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 17px;
  font-weight: bold;
  margin-bottom: 16px;
}

.contact-modal-close {
  width: 28px;
  height: 28px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  background: transparent;
  border-radius: 5px;
  font-size: 22px;
  line-height: 1;
}

.contact-modal-close:hover {
  color: var(--el-text-color-primary);
  background: rgba(var(--el-color-primary-rgb), .12);
}

.contact-modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}

.contact-form {
  padding: 4px 2px;
}

.contact-field + .contact-field {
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
</style>
