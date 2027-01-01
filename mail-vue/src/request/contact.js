import http from '@/axios/index.js';

export function contactList(keyword = '') {
    return http.get('/contact/list', {params: {keyword}});
}

export function contactAdd(email, name = '') {
    return http.post('/contact/add', {email, name});
}

export function contactUpdate(contactId, email, name = '') {
    return http.put('/contact/update', {contactId, email, name});
}

export function contactDelete(contactId) {
    return http.delete('/contact/delete', {params: {id: contactId}});
}
