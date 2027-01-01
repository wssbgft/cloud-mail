import http from '@/axios/index.js';
import {useSettingStore} from '@/store/setting.js';

export function driveList(params) {
    return http.get('/drive/list', {params});
}

export function driveMkdir(name, parentId) {
    return http.post('/drive/mkdir', {name, parentId});
}

export function driveRename(id, name) {
    return http.put('/drive/rename', {id, name});
}

export function driveUpload(file, parentId, onUploadProgress) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('parentId', parentId);
    return http.post('/drive/upload', formData, {
        noMsg: true,
        onUploadProgress,
        timeout: 0
    });
}

export function driveDelete(ids) {
    return http.delete('/drive/delete', {params: {ids: ids.join(',')}});
}

export async function driveFetchBlob(id, inline = false) {
    const baseURL = import.meta.env.VITE_BASE_URL || '';
    const settingStore = useSettingStore();
    const resp = await fetch(`${baseURL}/drive/download?id=${encodeURIComponent(id)}${inline ? '&inline=1' : ''}`, {
        method: 'GET',
        headers: {
            Authorization: `${localStorage.getItem('token') || ''}`,
            'accept-language': settingStore.lang || 'zh'
        }
    });

    const contentType = resp.headers.get('content-type') || '';
    if (!resp.ok || contentType.includes('application/json')) {
        let msg = `HTTP ${resp.status}`;
        try {
            const errData = await resp.json();
            if (errData && errData.message) msg = errData.message;
        } catch (e) {
            // 非 JSON 错误响应
        }
        throw new Error(msg);
    }

    return await resp.blob();
}

export function saveBlobAsFile(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function driveCreateShare(idOrIds, password = '') {
    const body = Array.isArray(idOrIds) ? { ids: idOrIds } : { id: idOrIds };
    body.password = String(password || '').trim().slice(0, 30);
    return http.post('/drive/share', body, { noMsg: true });
}

export async function driveShareInfo(code, pwd = '') {
    const baseURL = import.meta.env.VITE_BASE_URL || '';
    const resp = await fetch(`${baseURL}/drive-share/info?code=${encodeURIComponent(code)}${pwd ? `&pwd=${encodeURIComponent(pwd)}` : ''}`, {
        method: 'GET',
        headers: { 'accept-language': useSettingStore().lang || 'zh' }
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || data.code !== 200 || !data.data) {
        throw new Error(data?.message || 'Share not found');
    }
    return data.data;
}

export function driveShareDownloadUrl(code, inline = false, driveId, pwd = '') {
    const baseURL = import.meta.env.VITE_BASE_URL || '';
    const extraId = driveId !== undefined && driveId !== null ? `&id=${encodeURIComponent(driveId)}` : '';
    const extraPwd = pwd ? `&pwd=${encodeURIComponent(pwd)}` : '';
    return `${baseURL}/drive-share/download?code=${encodeURIComponent(code)}${inline ? '&inline=1' : ''}${extraId}${extraPwd}`;
}

export function driveSaveShare(code, parentId = 0, driveIds, pwd = '') {
    const body = { code, parentId };
    if (Array.isArray(driveIds) && driveIds.length) body.driveIds = driveIds;
    if (pwd) body.pwd = pwd;
    return http.post('/drive/save-share', body, { noMsg: true });
}

export function driveFolderList() {
    return http.get('/drive/folders', { noMsg: true });
}

export function sharePageLogin(email, password) {
    return http.post('/login', { email, password }, { noMsg: true });
}
