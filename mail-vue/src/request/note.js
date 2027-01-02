import http from '@/axios/index.js';

export function noteList(keyword = '') {
    return http.get('/note/list', { params: { keyword } });
}

export function noteDetail(id) {
    return http.get('/note/detail', { params: { id } });
}

export function noteAdd(title, content, color, pinned = 0) {
    return http.post('/note/add', { title, content, color, pinned });
}

export function noteUpdate(noteId, title, content, color) {
    return http.put('/note/update', { noteId, title, content, color });
}

export function noteTogglePin(noteId) {
    return http.put('/note/pin', { noteId });
}

export function noteDelete(id) {
    return http.delete('/note/delete', { params: { id } });
}
